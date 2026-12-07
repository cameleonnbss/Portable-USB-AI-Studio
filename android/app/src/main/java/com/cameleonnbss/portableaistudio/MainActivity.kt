package com.cameleonnbss.portableaistudio

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlertDialog
import android.content.Context
import android.content.pm.PackageManager
import android.os.Bundle
import android.text.InputType
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat

/**
 * Portable AI Studio for Android.
 *
 * The studio itself runs on your computer (the stick). This app is the screen and
 * the microphone: it loads the address you configure, keeps the session, allows
 * the microphone for voice input and goes back inside the app instead of leaving
 * it. Nothing is uploaded anywhere: it talks to your own machine on your network.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var prefs: android.content.SharedPreferences
    private var micRequest: PermissionRequest? = null
    private var pendingUrl: String? = null

    private val micPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val request = micRequest
        micRequest = null
        if (granted) {
            request?.grant( arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE) )
        } else {
            request?.deny()
            Toast.makeText(this, R.string.mic_denied, Toast.LENGTH_LONG).show()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = getSharedPreferences("studio", Context.MODE_PRIVATE)
        webView = WebView(this)
        setContentView(webView)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            loadWithOverviewMode = true
            useWideViewPort = true
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, url: String?): Boolean {
                // Keep the studio inside the app; open other sites externally.
                return if (url != null && url.startsWith(baseUrl())) {
                    view?.loadUrl(url)
                    false
                } else {
                    try {
                        startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(url)))
                    } catch (_: Exception) {}
                    true
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                if (request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
                    if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                    } else {
                        micRequest = request
                        micPermission.launch(Manifest.permission.RECORD_AUDIO)
                    }
                } else {
                    request.deny()
                }
            }
        }

        val saved = prefs.getString("server_url", "").orEmpty()
        if (saved.isBlank()) {
            askForServerUrl(firstRun = true)
        } else {
            pendingUrl = saved
            webView.loadUrl(saved)
        }
    }

    private fun baseUrl(): String = prefs.getString("server_url", "").orEmpty()

    private fun askForServerUrl(firstRun: Boolean = false) {
        val input = EditText(this).apply {
            inputType = InputType.TYPE_TEXT_VARIATION_URI
            hint = "http://192.168.1.20:1420"
            setText(prefs.getString("server_url", ""))
        }
        val dialog = AlertDialog.Builder(this)
            .setTitle(R.string.server_title)
            .setMessage(R.string.server_help)
            .setView(input)
            .setPositiveButton(R.string.connect) { _, _ ->
                var url = input.text.toString().trim()
                if (url.isBlank()) return@setPositiveButton
                if (!url.startsWith("http://") && !url.startsWith("https://")) url = "http://$url"
                url = url.trimEnd('/')
                prefs.edit().putString("server_url", url).apply()
                webView.loadUrl(url)
            }
        if (!firstRun) dialog.setNegativeButton(R.string.cancel, null)
        dialog.setNeutralButton(R.string.change_address) { _, _ -> askForServerUrl() }
        dialog.show()
    }

    override fun onBackPressed() {
        if (webView.canGoBack()) webView.goBack() else super.onBackPressed()
    }

    override fun onDestroy() {
        webView.destroy()
        super.onDestroy()
    }
}
