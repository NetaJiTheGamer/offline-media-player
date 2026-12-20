package com.vmp.mediaplayer

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

class MainActivity : TauriActivity() {
  @Volatile
  private var activeWebView: WebView? = null
  private var permissionPromptShownThisSession = false

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    ensurePermissionsAndSync(promptUser = true)
  }

  override fun onResume() {
    super.onResume()
    if (missingMediaPermissions().isEmpty()) {
      Thread { syncMediaStoreCache() }.start()
    }
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    activeWebView = webView
    webView.addJavascriptInterface(VmpAndroidBridge(), "VmpAndroid")
  }

  private fun requiredMediaPermissions(): List<String> {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      listOf(
        Manifest.permission.READ_MEDIA_VIDEO,
        Manifest.permission.READ_MEDIA_AUDIO,
        Manifest.permission.READ_MEDIA_IMAGES
      )
    } else {
      listOf(Manifest.permission.READ_EXTERNAL_STORAGE)
    }
  }

  private fun missingMediaPermissions(): List<String> {
    return requiredMediaPermissions().filter { perm ->
      ContextCompat.checkSelfPermission(this, perm) != PackageManager.PERMISSION_GRANTED
    }
  }

  private fun ensurePermissionsAndSync(promptUser: Boolean) {
    val missing = missingMediaPermissions()
    if (missing.isEmpty()) {
      Thread {
        syncMediaStoreCache()
        notifyFrontendPermissionsReady()
      }.start()
      return
    }
    if (promptUser) {
      permissionPromptShownThisSession = true
      try {
        requestPermissions(missing.toTypedArray()) {
          Thread {
            syncMediaStoreCache()
            notifyFrontendPermissionsReady()
          }.start()
        }
      } catch (_: Throwable) {
        // Fallback if ActivityResultLauncher isn't registered yet
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
          requestPermissions(missing.toTypedArray(), 9401)
        }
      }
    }
  }

  override fun onRequestPermissionsResult(
    requestCode: Int,
    permissions: Array<out String>,
    grantResults: IntArray
  ) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    if (requestCode == 9401) {
      Thread {
        syncMediaStoreCache()
        notifyFrontendPermissionsReady()
      }.start()
    }
  }

  private fun notifyFrontendPermissionsReady() {
    val wv = activeWebView ?: return
    wv.post {
      wv.evaluateJavascript(
        "window.dispatchEvent(new Event('vmp-android-permissions-granted'));",
        null
      )
    }
  }

  private fun syncMediaStoreCache(): Int {
    val items = JSONArray()
    val seen = HashSet<String>()

    fun queryCollection(uri: android.net.Uri, kind: String) {
      val projection = arrayOf(
        MediaStore.MediaColumns.DATA,
        MediaStore.MediaColumns.SIZE,
        MediaStore.MediaColumns.DATE_ADDED
      )
      try {
        contentResolver.query(uri, projection, null, null, null)?.use { cursor ->
          val dataCol = cursor.getColumnIndex(MediaStore.MediaColumns.DATA)
          val sizeCol = cursor.getColumnIndex(MediaStore.MediaColumns.SIZE)
          val dateCol = cursor.getColumnIndex(MediaStore.MediaColumns.DATE_ADDED)
          if (dataCol < 0) return
          while (cursor.moveToNext()) {
            val filePath = cursor.getString(dataCol)?.trim() ?: continue
            if (filePath.isEmpty() || !seen.add(filePath.lowercase())) continue
            val sizeBytes = if (sizeCol >= 0) cursor.getLong(sizeCol) else 0L
            val addedAt = if (dateCol >= 0) cursor.getLong(dateCol) else 0L
            val obj = JSONObject()
            obj.put("path", filePath)
            obj.put("kind", kind)
            obj.put("size", sizeBytes)
            obj.put("added_at", addedAt)
            items.put(obj)
          }
        }
      } catch (_: Throwable) {
        // Ignore collection query failures when permission is revoked
      }
    }

    queryCollection(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, "video")
    queryCollection(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, "audio")

    val json = items.toString()
    try {
      File(filesDir, "vmp_android_mediastore.json").writeText(json)
    } catch (_: Throwable) {}
    try {
      File(cacheDir, "vmp_android_mediastore.json").writeText(json)
    } catch (_: Throwable) {}

    return items.length()
  }

  inner class VmpAndroidBridge {
    @JavascriptInterface
    fun requestMediaPermissionsAndSync() {
      runOnUiThread { ensurePermissionsAndSync(promptUser = true) }
    }

    @JavascriptInterface
    fun syncMediaStoreNow(): Int {
      return syncMediaStoreCache()
    }

    @JavascriptInterface
    fun hasMediaPermissions(): Boolean {
      return missingMediaPermissions().isEmpty()
    }
  }
}
