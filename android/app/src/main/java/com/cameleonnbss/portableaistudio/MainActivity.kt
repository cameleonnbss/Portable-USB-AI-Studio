package com.cameleonnbss.portableaistudio

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlertDialog
import android.content.Context
import android.content.pm.PackageManager
import android.os.Bundle
import android.text.InputType
import android.view.ViewGroup
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Portable AI Studio for Android.
 *
 * The studio itself runs on your computer (the stick): Node, Python/PyTorch and
 * the model weights do not fit in an APK. This app is the phone screen for it.
 *
 * First run offers two ways in:
 *   • the six-digit pairing code shown in Studio Agent → Cluster → Link a device,
 *     which exchanges for a token and discovers the studio's LAN address;
 *   • or the address of the studio when you already know it.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var prefs: android.content.SharedPreferences
    private var micRequest: PermissionRequest? = null

    private val micPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val request = micRequest
        micRequest = null
        if (granted) {
            request?.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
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
            showConnectDialog(firstRun = true)
        } else {
            webView.loadUrl(saved)
        }
    }

    private fun baseUrl(): String = prefs.getString("server_url", "").orEmpty()

    private fun field(hint: String, inputType: Int = InputType.TYPE_CLASS_TEXT, value: String = ""): EditText {
        return EditText(this).apply {
            this.hint = hint
            this.inputType = inputType
            setText(value)
            setSingleLine(true)
        }
    }

    /**
     * Pairing exchanges the code with the studio and stores the URL it returns,
     * so the phone does not need to know the IP by heart. The address field is
     * only used to reach the studio the first time.
     */
    private fun showConnectDialog(firstRun: Boolean) {
        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 16, 48, 0)
        }
        val note = TextView(this).apply {
            text = getString(R.string.connect_help)
            textSize = 13f
        }
        val address = field("http://192.168.1.20:1420", InputType.TYPE_TEXT_VARIATION_URI, prefs.getString("server_url", ""))
        val code = field("Pairing code (6 digits)", InputType.TYPE_CLASS_NUMBER)
        val name = field("This phone", InputType.TYPE_CLASS_TEXT, "Android phone")
        layout.addView(note, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        layout.addView(address)
        layout.addView(code)
        layout.addView(name)

        val dialog = AlertDialog.Builder(this)
            .setTitle(R.string.connect_title)
            .setView(layout)
            .setPositiveButton(R.string.connect, null)
            .setNegativeButton(if (firstRun) R.string.quit else R.string.cancel) { _, _ ->
                if (firstRun) finish()
            }
            .setNeutralButton(R.string.manual) { _, _ -> showManualDialog() }
            .create()

        dialog.setOnShowListener {
            dialog.getButton(Button.BUTTON_POSITIVE).setOnClickListener {
                val typedAddress = normalizeAddress(address.text.toString())
                val typedCode = code.text.toString().trim()
                if (typedAddress.isEmpty()) {
                    Toast.makeText(this, R.string.address_required, Toast.LENGTH_LONG).show()
                    return@setOnClickListener
                }
                if (typedCode.isBlank()) {
                    // No code: plain address, as before.
                    saveAndLoad(typedAddress)
                    dialog.dismiss()
                    return@setOnClickListener
                }
                val label = name.text.toString().ifBlank { "Android phone" }
                pair(typedAddress, typedCode, label) { ok, message ->
                    runOnUiThread {
                        if (ok) dialog.dismiss() else Toast.makeText(this, message, Toast.LENGTH_LONG).show()
                    }
                }
            }
        }
        dialog.show()
    }

    private fun showManualDialog() {
        val input = field("http://192.168.1.20:1420", InputType.TYPE_TEXT_VARIATION_URI, prefs.getString("server_url", ""))
        AlertDialog.Builder(this)
            .setTitle(R.string.server_title)
            .setView(input)
            .setPositiveButton(R.string.connect) { _, _ ->
                val url = normalizeAddress(input.text.toString())
                if (url.isEmpty()) {
                    Toast.makeText(this, R.string.address_required, Toast.LENGTH_LONG).show()
                } else {
                    saveAndLoad(url)
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun normalizeAddress(raw: String): String {
        var url = raw.trim()
        if (url.isEmpty()) return ""
        if (!url.startsWith("http://") && !url.startsWith("https://")) url = "http://$url"
        return url.trimEnd('/')
    }

    private fun saveAndLoad(url: String) {
        prefs.edit().putString("server_url", url).apply()
        webView.loadUrl(url)
    }

    private fun pair(address: String, code: String, name: String, done: (Boolean, String) -> Unit) {
        Thread {
            var connection: HttpURLConnection? = null
            try {
                connection = URL("$address/api/devices/join").openConnection() as HttpURLConnection
                connection.requestMethod = "POST"
                connection.connectTimeout = 8000
                connection.readTimeout = 8000
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                val body = JSONObject()
                    .put("code", code)
                    .put("name", name)
                    .put("platform", "android")
                    .toString()
                connection.outputStream.use { it.write(body.toByteArray()) }
                val status = connection.responseCode
                val text = (if (status in 200..299) connection.inputStream else connection.errorStream)
                    ?.bufferedReader()?.use { it.readText() } ?: ""
                if (status !in 200..299) {
                    val message = try { JSONObject(text).optString("error") } catch (_: Exception) { "" }
                    done(false, message.ifBlank { getString(R.string.pair_failed) })
                    return@Thread
                }
                val json = JSONObject(text)
                val serverUrl = json.optJSONObject("server")?.optString("url").orEmpty()
                    .ifBlank { address }
                prefs.edit()
                    .putString("server_url", serverUrl)
                    .putString("device_token", json.optString("token"))
                    .putString("device_name", name)
                    .apply()
                runOnUiThread { webView.loadUrl(serverUrl) }
                done(true, "")
            } catch (err: Exception) {
                done(false, err.message ?: getString(R.string.pair_failed))
            } finally {
                connection?.disconnect()
            }
        }.start()
    }

    override fun onBackPressed() {
        if (webView.canGoBack()) webView.goBack() else super.onBackPressed()
    }

    override fun onDestroy() {
        webView.destroy()
        super.onDestroy()
    }
}
