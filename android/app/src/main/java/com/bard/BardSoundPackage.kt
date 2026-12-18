package com.bard

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTimestamp
import android.media.AudioTrack
import android.media.ToneGenerator
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import android.provider.Settings
import android.view.WindowManager
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableMap
import com.facebook.react.uimanager.ViewManager
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.roundToLong
import kotlin.math.sin

class BardSoundPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
      listOf(BardSoundModule(context))

  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
      emptyList()
}

/** A metronome that clicks through whatever audio output Android has, such as Bluetooth. */
private interface Clicker {
  /** When beat 0 sounds, in System.currentTimeMillis() time, without the output's delay. */
  val startEpochMs: Double

  fun stop()

  fun status(map: WritableMap)
}

/**
 * Writes the clicks as samples into a stream, so that the time between them is exact, whatever
 * the threads do. A beat that is late to be written only delays the whole stream.
 */
private class TrackClicker(bpm: Double, private val beatsPerBar: Int, usage: Int) : Clicker {
  private val rate = 44100
  private val track: AudioTrack
  private val thread: Thread
  @Volatile private var isRunning = true
  @Volatile private var error: String? = null
  private val playNanos: Long
  override val startEpochMs: Double

  init {
    val minimum =
        AudioTrack.getMinBufferSize(
            rate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT)
    track =
        AudioTrack.Builder()
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(usage)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build())
            .setAudioFormat(
                AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(rate)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build())
            .setTransferMode(AudioTrack.MODE_STREAM)
            // About 100 ms, so that Stop is heard soon.
            .setBufferSizeInBytes(max(minimum, rate / 10 * 2))
            .build()
    val normal = click(1000.0, 0.45)
    val accent = click(1600.0, 0.9)
    val framesPerBeat = rate * 60.0 / bpm
    track.play()
    playNanos = System.nanoTime()
    startEpochMs = System.currentTimeMillis().toDouble()
    thread =
        Thread({
              try {
                var beat = 0L
                while (isRunning) {
                  // From the start, so that rounding does not add up.
                  val from = (beat * framesPerBeat).roundToLong()
                  val to = ((beat + 1) * framesPerBeat).roundToLong()
                  val samples = ShortArray((to - from).toInt())
                  val sound = if (beat % beatsPerBar == 0L) accent else normal
                  sound.copyInto(samples, 0, 0, minOf(sound.size, samples.size))
                  var offset = 0
                  while (isRunning && offset < samples.size) {
                    val written = track.write(samples, offset, samples.size - offset)
                    if (written < 0) throw IllegalStateException("AudioTrack.write gave $written")
                    offset += written
                  }
                  beat++
                }
              } catch (e: Throwable) {
                error = "${e.javaClass.simpleName}: ${e.message}"
              }
            },
            "BardClicks")
    thread.start()
  }

  private fun click(frequency: Double, volume: Double): ShortArray {
    val frames = rate * 30 / 1000
    return ShortArray(frames) { i ->
      val t = i.toDouble() / rate
      (sin(2 * PI * frequency * t) * exp(-t / 0.008) * volume * Short.MAX_VALUE).toInt().toShort()
    }
  }

  override fun stop() {
    isRunning = false
    try {
      track.pause()
      track.flush()
    } catch (_: Throwable) {}
    thread.join(500)
    track.release()
  }

  override fun status(map: WritableMap) {
    map.putString("engine", "AudioTrack")
    error?.let { map.putString("error", it) }
    val stamp = AudioTimestamp()
    if (track.getTimestamp(stamp)) {
      // When frame 0 left the output, by the system's own account.
      val firstFrame = stamp.nanoTime - stamp.framePosition * 1_000_000_000L / rate
      map.putDouble("latencyMs", (firstFrame - playNanos) / 1e6)
      map.putDouble("playedFrames", stamp.framePosition.toDouble())
    } else {
      map.putString("latencyMs", "no timestamp")
    }
    map.putInt("underruns", track.underrunCount)
    map.putString("routedTo", track.routedDevice?.let { nameOf(it) } ?: "unknown")
  }
}

/** ToneGenerator beeps, started by a timer. Simpler, but at the mercy of the thread. */
private class ToneClicker(bpm: Double, private val beatsPerBar: Int) : Clicker {
  private val thread = HandlerThread("BardTones").apply { start() }
  private val handler = Handler(thread.looper)
  private val tones = ToneGenerator(AudioManager.STREAM_MUSIC, 90)
  private val periodMs = 60_000.0 / bpm
  // A moment from now, so that beat 0 is not late already.
  private val startUptime = SystemClock.uptimeMillis() + 200
  override val startEpochMs =
      System.currentTimeMillis() + (startUptime - SystemClock.uptimeMillis()).toDouble()
  @Volatile private var isRunning = true
  private var beats = 0L
  private var lateTotal = 0L
  private var lateMost = 0L

  init {
    schedule(0)
  }

  private fun schedule(beat: Long) {
    val planned = startUptime + (beat * periodMs).roundToLong()
    handler.postAtTime(
        {
          if (!isRunning) return@postAtTime
          val late = SystemClock.uptimeMillis() - planned
          tones.startTone(
              if (beat % beatsPerBar == 0L) ToneGenerator.TONE_DTMF_D
              else ToneGenerator.TONE_DTMF_1,
              40)
          synchronized(this) {
            beats++
            lateTotal += late
            lateMost = max(lateMost, late)
          }
          schedule(beat + 1)
        },
        planned)
  }

  override fun stop() {
    isRunning = false
    handler.removeCallbacksAndMessages(null)
    thread.quitSafely()
    tones.release()
  }

  override fun status(map: WritableMap) {
    map.putString("engine", "ToneGenerator")
    synchronized(this) {
      map.putDouble("beats", beats.toDouble())
      map.putDouble("lateAverageMs", if (beats > 0) lateTotal.toDouble() / beats else 0.0)
      map.putDouble("lateMostMs", lateMost.toDouble())
    }
  }
}

private fun nameOf(device: AudioDeviceInfo): String {
  val type =
      when (device.type) {
        AudioDeviceInfo.TYPE_BLUETOOTH_A2DP -> "Bluetooth A2DP"
        AudioDeviceInfo.TYPE_BLUETOOTH_SCO -> "Bluetooth SCO"
        AudioDeviceInfo.TYPE_BLE_HEADSET -> "Bluetooth LE headset"
        AudioDeviceInfo.TYPE_BLE_SPEAKER -> "Bluetooth LE speaker"
        AudioDeviceInfo.TYPE_BUILTIN_SPEAKER -> "Built-in speaker"
        AudioDeviceInfo.TYPE_BUILTIN_EARPIECE -> "Built-in earpiece"
        AudioDeviceInfo.TYPE_WIRED_HEADPHONES -> "Wired headphones"
        AudioDeviceInfo.TYPE_WIRED_HEADSET -> "Wired headset"
        AudioDeviceInfo.TYPE_USB_HEADSET -> "USB headset"
        AudioDeviceInfo.TYPE_USB_DEVICE -> "USB device"
        AudioDeviceInfo.TYPE_TELEPHONY -> "Telephony"
        else -> "Type ${device.type}"
      }
  return "$type (${device.productName})"
}

/**
 * For a test of the Performance metronome on the device: whether a plugin can play sound, where
 * it goes, how steady it is, and whether the screen can be kept on.
 */
class BardSoundModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  private var clicker: Clicker? = null

  override fun getName() = "BardSound"

  /** The audio outputs that Android knows of now, and the Android version. */
  @ReactMethod
  fun outputs(promise: Promise) {
    try {
      val audio = reactApplicationContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
      val list = Arguments.createArray()
      audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS).forEach { list.pushString(nameOf(it)) }
      val map = Arguments.createMap()
      map.putArray("outputs", list)
      map.putInt("sdk", Build.VERSION.SDK_INT)
      map.putBoolean("isBluetoothA2dpOn", @Suppress("DEPRECATION") audio.isBluetoothA2dpOn)
      map.putInt("musicVolume", audio.getStreamVolume(AudioManager.STREAM_MUSIC))
      map.putInt("musicVolumeMax", audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC))
      promise.resolve(map)
    } catch (e: Throwable) {
      promise.reject("OUTPUTS", "${e.javaClass.simpleName}: ${e.message}", e)
    }
  }

  /**
   * Starts clicking. `engine` is "track" or "tone", `usage` is "media" or "sonification".
   * Resolves with the time of beat 0, in Date.now() time.
   */
  @ReactMethod
  fun start(options: ReadableMap, promise: Promise) {
    try {
      synchronized(this) {
        clicker?.stop()
        val bpm = options.getDouble("bpm")
        val beatsPerBar = options.getInt("beatsPerBar")
        val usage =
            if (options.getString("usage") == "sonification")
                AudioAttributes.USAGE_ASSISTANCE_SONIFICATION
            else AudioAttributes.USAGE_MEDIA
        clicker =
            if (options.getString("engine") == "tone") ToneClicker(bpm, beatsPerBar)
            else TrackClicker(bpm, beatsPerBar, usage)
        promise.resolve(clicker!!.startEpochMs)
      }
    } catch (e: Throwable) {
      clicker = null
      promise.reject("START", "${e.javaClass.simpleName}: ${e.message}", e)
    }
  }

  @ReactMethod
  fun stop(promise: Promise) {
    try {
      synchronized(this) {
        clicker?.stop()
        clicker = null
      }
      promise.resolve(null)
    } catch (e: Throwable) {
      promise.reject("STOP", "${e.javaClass.simpleName}: ${e.message}", e)
    }
  }

  /** Numbers about the running clicks, or null if none run. */
  @ReactMethod
  fun status(promise: Promise) {
    try {
      synchronized(this) {
        val running = clicker
        if (running == null) {
          promise.resolve(null)
          return
        }
        val map = Arguments.createMap()
        running.status(map)
        promise.resolve(map)
      }
    } catch (e: Throwable) {
      promise.reject("STATUS", "${e.javaClass.simpleName}: ${e.message}", e)
    }
  }

  /** Keeps the screen of the activity that shows Bard on, or lets it go off again. */
  @ReactMethod
  fun keepAwake(isOn: Boolean, promise: Promise) {
    val activity = reactApplicationContext.currentActivity
    if (activity == null) {
      promise.reject("AWAKE", "There is no current activity.")
      return
    }
    activity.runOnUiThread {
      try {
        val flag = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
        if (isOn) activity.window.addFlags(flag) else activity.window.clearFlags(flag)
        val map = Arguments.createMap()
        map.putString("activity", activity.javaClass.name)
        map.putBoolean("isFlagSet", (activity.window.attributes.flags and flag) != 0)
        map.putInt(
            "screenOffTimeoutMs",
            Settings.System.getInt(
                activity.contentResolver, Settings.System.SCREEN_OFF_TIMEOUT, -1))
        promise.resolve(map)
      } catch (e: Throwable) {
        promise.reject("AWAKE", "${e.javaClass.simpleName}: ${e.message}", e)
      }
    }
  }

  override fun invalidate() {
    synchronized(this) {
      clicker?.stop()
      clicker = null
    }
    reactApplicationContext.currentActivity?.let { activity ->
      activity.runOnUiThread {
        activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      }
    }
    super.invalidate()
  }
}
