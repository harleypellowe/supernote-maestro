package com.bard

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.view.WindowManager
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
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

private const val RATE = 44100

/**
 * Silence before the first click. Bluetooth loses what is played while it wakes up: without
 * this, the first beat was not heard on the Manta, with 125 ms only sometimes, with 250 ms always.
 */
private const val LEAD_IN_MS = 175

/**
 * Writes metronome clicks as samples into a stream, so that the time between them is exact,
 * whatever the threads do. The bar comes from `pattern`: a level for each beat, 2 for the
 * accent on beat 1, 1 for a lighter one (as on beat 4 in 6/8), 0 for the others.
 */
private class Metronome(bpm: Double, pattern: IntArray) {
  private val track: AudioTrack
  private val thread: Thread
  private val framesPerBeat = RATE * 60.0 / bpm
  private val clicks = arrayOf(click(1000.0, 0.45), click(1300.0, 0.65), click(1600.0, 0.9))
  @Volatile private var isRunning = true
  /** The pattern for the next bar, and who waits to hear when it starts. */
  private var next: Pair<IntArray, Promise?>? = null
  /** When beat 1 of the first bar is played, in System.currentTimeMillis() time. */
  val startEpochMs: Double

  init {
    val minimum =
        AudioTrack.getMinBufferSize(RATE, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT)
    track =
        AudioTrack.Builder()
            // As media: as a sound of the system, nothing was heard through Bluetooth.
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build())
            .setAudioFormat(
                AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(RATE)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build())
            .setTransferMode(AudioTrack.MODE_STREAM)
            // About 100 ms, so that Stop is heard soon.
            .setBufferSizeInBytes(max(minimum, RATE / 10 * 2))
            .build()
    track.play()
    startEpochMs = System.currentTimeMillis().toDouble() + LEAD_IN_MS
    next = Pair(pattern, null)
    thread = Thread({ write() }, "BardMetronome")
    thread.start()
  }

  /** Changes the bar from the next beat 1 on. Resolves with when that beat is played. */
  fun setPattern(pattern: IntArray, promise: Promise) {
    synchronized(this) {
      next?.second?.resolve(null)
      next = Pair(pattern, promise)
    }
  }

  private fun write() {
    try {
      writeAll(ShortArray(RATE * LEAD_IN_MS / 1000))
      var pattern = IntArray(0)
      // Beats from the first one, so that rounding does not add up.
      var beat = 0L
      while (isRunning) {
        synchronized(this) {
          next?.let { (changed, promise) ->
            pattern = changed
            promise?.resolve(startEpochMs + beat * framesPerBeat * 1000 / RATE)
            next = null
          }
        }
        for (level in pattern) {
          if (!isRunning) break
          val from = (beat * framesPerBeat).roundToLong()
          val to = ((beat + 1) * framesPerBeat).roundToLong()
          val samples = ShortArray((to - from).toInt())
          val sound = clicks[level.coerceIn(0, 2)]
          sound.copyInto(samples, 0, 0, minOf(sound.size, samples.size))
          writeAll(samples)
          beat++
        }
        if (pattern.isEmpty()) break
      }
    } catch (e: Throwable) {
      // The beat on the screen goes on without the sound.
      android.util.Log.w("BardMetronome", "Writing the clicks failed", e)
    }
  }

  private fun writeAll(samples: ShortArray) {
    var offset = 0
    while (isRunning && offset < samples.size) {
      val written = track.write(samples, offset, samples.size - offset)
      if (written < 0) throw IllegalStateException("AudioTrack.write gave $written")
      offset += written
    }
  }

  private fun click(frequency: Double, volume: Double): ShortArray {
    val frames = RATE * 30 / 1000
    return ShortArray(frames) { i ->
      val t = i.toDouble() / RATE
      (sin(2 * PI * frequency * t) * exp(-t / 0.008) * volume * Short.MAX_VALUE).toInt().toShort()
    }
  }

  fun stop() {
    isRunning = false
    synchronized(this) {
      next?.second?.resolve(null)
      next = null
    }
    try {
      track.pause()
      track.flush()
    } catch (_: Throwable) {}
    thread.join(500)
    track.release()
  }
}

/**
 * The metronome of the Performance tool, which clicks through whatever audio output Android has.
 * Supernote devices have no speaker, so that is Bluetooth.
 */
class BardSoundModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  private var metronome: Metronome? = null

  override fun getName() = "BardSound"

  private fun patternOf(levels: ReadableArray) = IntArray(levels.size()) { levels.getInt(it) }

  /** Starts clicking. Resolves with when beat 1 is played, in Date.now() time. */
  @ReactMethod
  fun start(bpm: Double, pattern: ReadableArray, promise: Promise) {
    try {
      synchronized(this) {
        metronome?.stop()
        metronome = Metronome(bpm, patternOf(pattern))
        promise.resolve(metronome!!.startEpochMs)
      }
    } catch (e: Throwable) {
      metronome = null
      promise.reject("START", "${e.javaClass.simpleName}: ${e.message}", e)
    }
  }

  /** Changes the bar from the next beat 1. Resolves with its time, or null if nothing runs. */
  @ReactMethod
  fun setPattern(pattern: ReadableArray, promise: Promise) {
    synchronized(this) {
      val running = metronome
      if (running == null) promise.resolve(null)
      else running.setPattern(patternOf(pattern), promise)
    }
  }

  @ReactMethod
  fun stop(promise: Promise) {
    try {
      synchronized(this) {
        metronome?.stop()
        metronome = null
      }
      promise.resolve(null)
    } catch (e: Throwable) {
      promise.reject("STOP", "${e.javaClass.simpleName}: ${e.message}", e)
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
        promise.resolve((activity.window.attributes.flags and flag) != 0)
      } catch (e: Throwable) {
        promise.reject("AWAKE", "${e.javaClass.simpleName}: ${e.message}", e)
      }
    }
  }

  override fun invalidate() {
    synchronized(this) {
      metronome?.stop()
      metronome = null
    }
    reactApplicationContext.currentActivity?.let { activity ->
      activity.runOnUiThread {
        activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      }
    }
    super.invalidate()
  }
}
