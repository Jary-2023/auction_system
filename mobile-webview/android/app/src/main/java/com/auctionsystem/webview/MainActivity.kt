package com.auctionsystem.webview

import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.appcompat.app.AppCompatActivity
import com.auctionsystem.webview.databinding.ActivityMainBinding

class MainActivity : AppCompatActivity() {
    private lateinit var binding: ActivityMainBinding
    private lateinit var appPreferences: AppPreferences
    private var pendingPermissionRequest: PermissionRequest? = null
    private val mediaPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { results ->
        val cameraGranted = results[android.Manifest.permission.CAMERA] == true
        val audioGranted = results[android.Manifest.permission.RECORD_AUDIO] == true
        if (cameraGranted && audioGranted) {
            pendingPermissionRequest?.grant(
                arrayOf(
                    PermissionRequest.RESOURCE_VIDEO_CAPTURE,
                    PermissionRequest.RESOURCE_AUDIO_CAPTURE
                )
            )
        } else {
            pendingPermissionRequest?.deny()
        }
        pendingPermissionRequest = null
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        appPreferences = AppPreferences(this)
        setupAddressBar()
        setupWebView()
        loadSavedUrl()
    }

    private fun setupAddressBar() {
        binding.serverAddressInput.setText(appPreferences.getBaseUrl())

        binding.openButton.setOnClickListener {
            openCurrentInputUrl()
        }

        binding.resetButton.setOnClickListener {
            val defaultUrl = BuildConfig.DEFAULT_BASE_URL
            binding.serverAddressInput.setText(defaultUrl)
            appPreferences.saveBaseUrl(defaultUrl)
            loadUrl(defaultUrl)
        }

        binding.reloadButton.setOnClickListener {
            binding.webView.reload()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupWebView() {
        with(binding.webView.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            cacheMode = WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            mediaPlaybackRequiresUserGesture = false
        }

        binding.webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    handleMediaPermissionRequest(request)
                }
            }
        }
        binding.webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                return false
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                binding.progressBar.visibility = View.VISIBLE
                binding.statusText.text = getString(R.string.status_loading, url ?: "")
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                binding.progressBar.visibility = View.GONE
                binding.statusText.text = getString(R.string.status_connected, url ?: "")
            }
        }
    }

    private fun handleMediaPermissionRequest(request: PermissionRequest) {
        val resources = request.resources.toSet()
        val wantsVideo = resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
        val wantsAudio = resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)

        if (!wantsVideo && !wantsAudio) {
            request.grant(request.resources)
            return
        }

        val needsCamera = wantsVideo && ContextCompat.checkSelfPermission(
            this,
            android.Manifest.permission.CAMERA
        ) != PackageManager.PERMISSION_GRANTED
        val needsAudio = wantsAudio && ContextCompat.checkSelfPermission(
            this,
            android.Manifest.permission.RECORD_AUDIO
        ) != PackageManager.PERMISSION_GRANTED

        if (!needsCamera && !needsAudio) {
            request.grant(request.resources)
            return
        }

        pendingPermissionRequest?.deny()
        pendingPermissionRequest = request

        val permissions = buildList {
            if (needsCamera) add(android.Manifest.permission.CAMERA)
            if (needsAudio) add(android.Manifest.permission.RECORD_AUDIO)
        }.toTypedArray()

        mediaPermissionLauncher.launch(permissions)
    }

    private fun loadSavedUrl() {
        loadUrl(appPreferences.getBaseUrl())
    }

    private fun openCurrentInputUrl() {
        val raw = binding.serverAddressInput.text?.toString()?.trim().orEmpty()
        val normalized = normalizeUrl(raw)
        binding.serverAddressInput.setText(normalized)
        appPreferences.saveBaseUrl(normalized)
        loadUrl(normalized)
    }

    private fun loadUrl(url: String) {
        binding.webView.loadUrl(url)
    }

    private fun normalizeUrl(raw: String): String {
        if (raw.isBlank()) {
            return BuildConfig.DEFAULT_BASE_URL
        }

        val withScheme = if (raw.startsWith("http://") || raw.startsWith("https://")) {
            raw
        } else {
            "http://$raw"
        }

        val uri = Uri.parse(withScheme)
        val path = uri.path ?: ""
        return if (path.isBlank() || path == "/") {
            withScheme.trimEnd('/')
        } else {
            withScheme
        }
    }

    override fun onBackPressed() {
        if (::binding.isInitialized && binding.webView.canGoBack()) {
            binding.webView.goBack()
            return
        }
        super.onBackPressed()
    }
}
