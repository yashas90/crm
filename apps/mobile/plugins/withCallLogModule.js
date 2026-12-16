const { withAndroidManifest, withDangerousMod } = require("expo/config-plugins");
const fs = require("node:fs");
const path = require("node:path");

const CALL_LOG_MODULE_KT = `package com.propninja.crm

import android.Manifest
import android.content.pm.PackageManager
import android.provider.CallLog.Calls
import android.telephony.SubscriptionManager
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableMap

/**
 * Reads one outgoing call placed from this CRM. It does not upload call history.
 */
class CallLogModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName() = "CallLogModule"

    private fun hasPermission(): Boolean =
        ContextCompat.checkSelfPermission(reactContext, Manifest.permission.READ_CALL_LOG) ==
            PackageManager.PERMISSION_GRANTED

    @ReactMethod
    fun getLastCallDuration(phoneNumber: String, afterTimestampMs: Double, promise: Promise) {
        val matched = matchOutgoing(phoneNumber, afterTimestampMs)
        if (matched.kind == "outgoing") {
            promise.resolve(matched.durationSeconds)
        } else {
            promise.resolve(null)
        }
    }

    @ReactMethod
    fun listSimSubscriptions(promise: Promise) {
        val result = Arguments.createArray()
        val granted =
            ContextCompat.checkSelfPermission(reactContext, Manifest.permission.READ_PHONE_STATE) ==
                PackageManager.PERMISSION_GRANTED
        if (!granted) {
            promise.resolve(result)
            return
        }
        try {
            val manager = reactContext.getSystemService(SubscriptionManager::class.java)
            val infos = manager?.activeSubscriptionInfoList ?: emptyList()
            for (info in infos) {
                val row = Arguments.createMap()
                row.putString("subscriptionId", info.subscriptionId.toString())
                row.putInt("slot", info.simSlotIndex + 1)
                row.putString("label", "SIM " + (info.simSlotIndex + 1))
                result.pushMap(row)
            }
        } catch (_: Exception) {
            promise.resolve(result)
            return
        }
        promise.resolve(result)
    }

    @ReactMethod
    fun matchOutgoingCall(phoneNumber: String, afterTimestampMs: Double, promise: Promise) {
        val matched = matchOutgoing(phoneNumber, afterTimestampMs)
        val map = Arguments.createMap()
        map.putString("kind", matched.kind)
        if (matched.kind == "outgoing") {
            map.putDouble("durationSeconds", matched.durationSeconds)
            map.putString("callLogId", matched.callLogId)
        }
        promise.resolve(map)
    }

    private data class OutgoingMatch(
        val kind: String,
        val durationSeconds: Double = 0.0,
        val callLogId: String = "",
    )

    private fun matchOutgoing(phoneNumber: String, afterTimestampMs: Double): OutgoingMatch {
        if (!hasPermission()) return OutgoingMatch("permission_denied")
        return try {
            val cursor = reactContext.contentResolver.query(
                Calls.CONTENT_URI,
                arrayOf(Calls._ID, Calls.DURATION, Calls.DATE, Calls.NUMBER, Calls.TYPE),
                "\${Calls.DATE} >= ?",
                arrayOf(afterTimestampMs.toLong().toString()),
                "\${Calls.DATE} DESC",
            )
            var matches = 0
            var duration = 0.0
            var callLogId = ""
            cursor?.use {
                val idIdx = it.getColumnIndexOrThrow(Calls._ID)
                val durationIdx = it.getColumnIndexOrThrow(Calls.DURATION)
                val numberIdx = it.getColumnIndexOrThrow(Calls.NUMBER)
                val typeIdx = it.getColumnIndexOrThrow(Calls.TYPE)
                var scanned = 0
                while (it.moveToNext() && scanned < 80) {
                    scanned += 1
                    val callType = it.getInt(typeIdx)
                    // AOSP outgoing is 2. OnePlus logs a VoWiFi outgoing call as 100.
                    // 101 is VoWiFi incoming and must not match.
                    if (callType != Calls.OUTGOING_TYPE && callType != 100) continue
                    val number = it.getString(numberIdx) ?: continue
                    if (!numbersMatch(number, phoneNumber)) continue
                    matches += 1
                    if (matches == 1) {
                        duration = it.getLong(durationIdx).toDouble()
                        callLogId = it.getLong(idIdx).toString()
                    }
                }
            }
            when {
                matches == 0 -> OutgoingMatch("no_match")
                matches > 1 -> OutgoingMatch("ambiguous")
                else -> OutgoingMatch("outgoing", duration, callLogId)
            }
        } catch (e: Exception) {
            OutgoingMatch("read_failed")
        }
    }

    /**
     * Returns only rows whose Indian mobile key is in the CRM key list.
     * Unmatched personal numbers are not included.
     */
    @ReactMethod
    fun matchCustomerCalls(phoneKeysJson: String, sinceTimestampMs: Double, promise: Promise) {
        val result = Arguments.createArray()
        if (!hasPermission()) {
            val denied = Arguments.createMap()
            denied.putString("kind", "permission_denied")
            result.pushMap(denied)
            promise.resolve(result)
            return
        }
        val keys = HashSet<String>()
        try {
            val parsed = org.json.JSONArray(phoneKeysJson)
            for (index in 0 until parsed.length()) {
                val key = parsed.optString(index)
                if (key.length == 10) keys.add(key)
            }
        } catch (_: Exception) {
            promise.resolve(result)
            return
        }
        if (keys.isEmpty()) {
            promise.resolve(result)
            return
        }
        val projection = arrayOf(Calls._ID, Calls.NUMBER, Calls.TYPE, Calls.DURATION, Calls.DATE)
        try {
            val cursor = reactContext.contentResolver.query(
                Calls.CONTENT_URI,
                projection,
                Calls.DATE + " >= ?",
                arrayOf(sinceTimestampMs.toLong().toString()),
                Calls.DATE + " ASC",
            )
            cursor?.use {
                val idIdx = it.getColumnIndexOrThrow(Calls._ID)
                val numberIdx = it.getColumnIndexOrThrow(Calls.NUMBER)
                val typeIdx = it.getColumnIndexOrThrow(Calls.TYPE)
                val durationIdx = it.getColumnIndexOrThrow(Calls.DURATION)
                val dateIdx = it.getColumnIndexOrThrow(Calls.DATE)
                var matched = 0
                while (it.moveToNext()) {
                    val rowDate = it.getLong(dateIdx)
                    if (matched >= 100) {
                        val limited = Arguments.createMap()
                        limited.putString("kind", "batch_limited")
                        limited.putDouble("resumeAfterMs", rowDate.toDouble())
                        result.pushMap(limited)
                        break
                    }
                    val callType = it.getInt(typeIdx)
                    val allowed =
                        callType == Calls.INCOMING_TYPE ||
                            callType == Calls.OUTGOING_TYPE ||
                            callType == Calls.MISSED_TYPE ||
                            callType == 5 ||
                            callType == 100 ||
                            callType == 101
                    if (!allowed) continue
                    val number = it.getString(numberIdx) ?: continue
                    val key = indianMobileKey(number) ?: continue
                    if (!keys.contains(key)) continue
                    val row = Arguments.createMap()
                    row.putString("kind", "matched")
                    row.putString("callLogId", it.getLong(idIdx).toString())
                    row.putString("phoneKey", key)
                    row.putInt("callType", callType)
                    row.putDouble("durationSeconds", it.getLong(durationIdx).toDouble())
                    row.putDouble("startedAtMs", it.getLong(dateIdx).toDouble())
                    result.pushMap(row)
                    matched += 1
                }
            }
            val oldestCursor = reactContext.contentResolver.query(
                Calls.CONTENT_URI,
                arrayOf(Calls.DATE),
                null,
                null,
                Calls.DATE + " ASC LIMIT 1",
            )
            oldestCursor?.use {
                if (it.moveToNext()) {
                    val oldest = it.getLong(0)
                    if (oldest > sinceTimestampMs.toLong() + 60_000L) {
                        val gap = Arguments.createMap()
                        gap.putString("kind", "handset_history_unavailable")
                        gap.putDouble("oldestAvailableMs", oldest.toDouble())
                        result.pushMap(gap)
                    }
                }
            }
            promise.resolve(result)
        } catch (_: Exception) {
            val failed = Arguments.createMap()
            failed.putString("kind", "read_failed")
            result.pushMap(failed)
            promise.resolve(result)
        }
    }

    private fun indianMobileKey(raw: String): String? {
        val digits = raw.replace(Regex("[^\\\\d]"), "")
        val national = when {
            digits.length == 12 && digits.startsWith("91") -> digits.substring(2)
            digits.length == 11 && digits.startsWith("0") -> digits.substring(1)
            digits.length == 10 -> digits
            else -> return null
        }
        if (national.length != 10) return null
        val first = national[0]
        if (first < '6' || first > '9') return null
        return national
    }

    /**
     * Broad call-history reads are disabled. This does not query the phone call log.
     */
    @ReactMethod
    fun getRecentCalls(sinceTimestampMs: Double, limit: Double, promise: Promise) {
        promise.resolve(Arguments.createArray())
    }

    private fun numbersMatch(a: String, b: String): Boolean {
        val left = indianMobileKey(a)
        val right = indianMobileKey(b)
        return left != null && left == right
    }
}
`;

const CALL_LOG_PACKAGE_KT = `package com.propninja.crm

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class CallLogPackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
        listOf(CallLogModule(context))

    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
        emptyList()
}
`;

/**
 * Writes the Kotlin source files into the generated Android project.
 */
function withCallLogKotlinFiles(config) {
  return withDangerousMod(config, [
    "android",
    (modConfig) => {
      const srcDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        "app/src/main/java/com/propninja/crm",
      );

      fs.mkdirSync(srcDir, { recursive: true });
      fs.writeFileSync(path.join(srcDir, "CallLogModule.kt"), CALL_LOG_MODULE_KT, "utf8");
      fs.writeFileSync(path.join(srcDir, "CallLogPackage.kt"), CALL_LOG_PACKAGE_KT, "utf8");

      // Patch MainApplication.kt to register CallLogPackage
      const mainAppPath = path.join(srcDir, "MainApplication.kt");
      if (fs.existsSync(mainAppPath)) {
        let src = fs.readFileSync(mainAppPath, "utf8");

        const alreadyPatched = src.includes("CallLogPackage");
        if (!alreadyPatched) {
          src = src.replace(
            "val packages = PackageList(this).packages",
            "val packages = PackageList(this).packages\n            packages.add(CallLogPackage())",
          );
          fs.writeFileSync(mainAppPath, src, "utf8");
        }
      }

      return modConfig;
    },
  ]);
}

/**
 * Adds READ_CALL_LOG to AndroidManifest.xml.
 */
function withCallLogPermission(config) {
  return withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;
    if (!manifest["uses-permission"]) manifest["uses-permission"] = [];

    for (const name of [
      "android.permission.READ_CALL_LOG",
      "android.permission.READ_PHONE_STATE",
    ]) {
      const alreadyDeclared = manifest["uses-permission"].some(
        (p) => p.$?.["android:name"] === name,
      );
      if (!alreadyDeclared) {
        manifest["uses-permission"].push({ $: { "android:name": name } });
      }
    }

    return modConfig;
  });
}

function withCallLogModule(config) {
  return withCallLogKotlinFiles(withCallLogPermission(config));
}

module.exports = withCallLogModule;
