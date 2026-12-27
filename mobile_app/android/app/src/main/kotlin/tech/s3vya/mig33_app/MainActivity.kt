package tech.s3vya.mig33_app

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.provider.ContactsContract
import kotlin.concurrent.thread
import android.media.AudioAttributes
import android.media.SoundPool
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.view.WindowManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    private val CONTACTS_REQUEST = 4133
    private var pool: SoundPool? = null

    private var contactsResult: MethodChannel.Result? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "mig33/contacts").setMethodCallHandler { call, result ->
            val granted = checkSelfPermission(Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED
            when (call.method) {
                "granted" -> result.success(granted)
                "ask" -> when {
                    granted -> result.success(true)
                    contactsResult != null -> result.success(false)
                    else -> {
                        contactsResult = result
                        requestPermissions(arrayOf(Manifest.permission.READ_CONTACTS), CONTACTS_REQUEST)
                    }
                }
                "read" -> if (granted) sendContacts(result) else result.error("denied", "Contacts permission was not given", null)
                else -> result.notImplemented()
            }
        }
        // The screen stays on while a live is open.
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "mig33/screen").setMethodCallHandler { call, result ->
            if (call.method != "keepOn") return@setMethodCallHandler result.notImplemented()
            if (call.arguments == true) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            result.success(null)
        }
        val attributes = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_GAME)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()
        val soundPool = SoundPool.Builder().setMaxStreams(4).setAudioAttributes(attributes).build()
        pool = soundPool
        // R.raw references also keep these files through resource shrinking.
        val sounds = mapOf(
            "card" to R.raw.mig_card,
            "win" to R.raw.mig_win,
            "start" to R.raw.mig_start,
            "turn" to R.raw.mig_turn,
            "tick" to R.raw.mig_tick,
            "lose" to R.raw.mig_lose,
            "dice" to R.raw.mig_dice,
            "bat" to R.raw.mig_bat,
            "six" to R.raw.mig_six,
            "out" to R.raw.mig_out,
            "jackpot" to R.raw.mig_jackpot,
            "message" to R.raw.mig_message,
            "notify" to R.raw.mig_notify,
        ).mapValues { soundPool.load(this, it.value, 1) }

        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "mig33/fx").setMethodCallHandler { call, result ->
            when (call.method) {
                "play" -> {
                    sounds[call.arguments as? String]?.let { soundPool.play(it, 1f, 1f, 1, 0, 1f) }
                    result.success(null)
                }
                "vibrate" -> {
                    vibrate((call.arguments as? List<*>).orEmpty().mapNotNull { (it as? Number)?.toLong() })
                    result.success(null)
                }
                else -> result.notImplemented()
            }
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != CONTACTS_REQUEST) return
        val result = contactsResult ?: return
        contactsResult = null
        result.success(grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED)
    }

    // Name and number only, read off the main thread.
    private fun sendContacts(result: MethodChannel.Result) {
        thread {
            try {
                val phone = ContactsContract.CommonDataKinds.Phone.CONTENT_URI
                val columns = arrayOf(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME, ContactsContract.CommonDataKinds.Phone.NUMBER)
                val rows = mutableListOf<Map<String, String>>()
                contentResolver.query(phone, columns, null, null, null)?.use { c ->
                    while (c.moveToNext()) {
                        val number = c.getString(1) ?: continue
                        rows.add(mapOf("name" to (c.getString(0) ?: ""), "number" to number))
                    }
                }
                runOnUiThread { result.success(rows) }
            } catch (e: Exception) {
                runOnUiThread { result.error("failed", "Could not read your contacts.", null) }
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun vibrate(pattern: List<Long>) {
        val vibrator = getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator ?: return
        if (pattern.isEmpty() || !vibrator.hasVibrator()) return
        val timings = (listOf(0L) + pattern).toLongArray() // starts with the pause before the first buzz
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (vibrator.hasAmplitudeControl()) {
                // Gentle: about a third of full strength, silent in the gaps.
                val strength = IntArray(timings.size) { if (it % 2 == 1) 80 else 0 }
                vibrator.vibrate(VibrationEffect.createWaveform(timings, strength, -1))
            } else {
                vibrator.vibrate(VibrationEffect.createWaveform(timings, -1))
            }
        } else {
            vibrator.vibrate(timings, -1)
        }
    }

    override fun onDestroy() {
        pool?.release()
        pool = null
        super.onDestroy()
    }
}
