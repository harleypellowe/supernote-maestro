package com.maestro

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import android.os.Environment
import java.io.File
import java.nio.charset.Charset
import java.util.concurrent.Executors

class MaestroFilesPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
      listOf(MaestroFilesModule(context))

  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
      emptyList()
}

/**
 * Writes files, which sn-plugin-lib cannot do, and only into the EXPORT folder, which is
 * FileUtils.getExportPath() in JavaScript.
 */
class MaestroFilesModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  private val worker = Executors.newSingleThreadExecutor()

  override fun getName() = "MaestroFiles"

  /**
   * Writes text to a file, replacing it if it exists. `encoding` is "utf8", or "latin1" for
   * bytes given as characters 0 to 255, as in a PDF.
   */
  @ReactMethod
  fun writeFile(path: String, text: String, encoding: String, promise: Promise) {
    worker.execute {
      try {
        val charset =
            when (encoding) {
              "utf8" -> Charsets.UTF_8
              "latin1" -> Charsets.ISO_8859_1
              else -> throw IllegalArgumentException("Unknown encoding $encoding")
            }
        val file = File(path).canonicalFile
        // Only into the EXPORT folder, so that no mistake in JavaScript can replace a note.
        // Canonical paths, so that ".." and links cannot lead out of it.
        val export = File(Environment.getExternalStorageDirectory(), "EXPORT").canonicalFile
        if (!file.path.startsWith(export.path + File.separator)) {
          throw SecurityException("Maestro only writes into ${export.path}, not ${file.path}.")
        }
        file.parentFile?.mkdirs()
        // Written next to it first, so that a failure does not leave half a file.
        val temporary = File(file.parentFile, file.name + ".part")
        temporary.writeBytes(text.toByteArray(charset as Charset))
        if (file.exists() && !file.delete()) {
          throw IllegalStateException("${file.path} could not be replaced.")
        }
        if (!temporary.renameTo(file)) {
          throw IllegalStateException("${file.path} could not be written.")
        }
        promise.resolve(file.length().toDouble())
      } catch (e: Throwable) {
        promise.reject("WRITE", "${e.javaClass.simpleName}: ${e.message}", e)
      }
    }
  }

  override fun invalidate() {
    worker.shutdown()
    super.invalidate()
  }
}
