package com.focusgate.app.util

import com.focusgate.app.policy.RemotePolicySync

/**
 * Tiny pure-Kotlin JSON codec used by local personal-data helpers so they can
 * be unit tested on the JVM without Android's `org.json` stubs. Parsing reuses
 * the app's existing mini parser; stringify handles the scalar/Map/List subset
 * used by local files and backups.
 */
object FgJson {
    fun parseObject(raw: String?): Map<String, Any?>? {
        if (raw.isNullOrBlank()) return null
        return runCatching { RemotePolicySync.parseJsonObject(raw) }.getOrNull()
    }

    fun parseArray(raw: String?): List<Any?>? {
        if (raw.isNullOrBlank()) return null
        val wrapped = parseObject("""{"v":$raw}""") ?: return null
        @Suppress("UNCHECKED_CAST")
        return wrapped["v"] as? List<Any?>
    }

    fun stringify(value: Any?, pretty: Boolean = false): String {
        val sb = StringBuilder()
        write(sb, value, pretty, 0)
        return sb.toString()
    }

    private fun write(sb: StringBuilder, value: Any?, pretty: Boolean, depth: Int) {
        when (value) {
            null -> sb.append("null")
            is Boolean -> sb.append(if (value) "true" else "false")
            is Int, is Long, is Short, is Byte -> sb.append(value.toString())
            is Number -> {
                val d = value.toDouble()
                if (d.isFinite() && d == Math.floor(d) && Math.abs(d) < 1e15) {
                    sb.append(d.toLong().toString())
                } else if (d.isFinite()) {
                    sb.append(d.toString())
                } else {
                    sb.append("null")
                }
            }
            is String -> writeString(sb, value)
            is Map<*, *> -> {
                sb.append('{')
                var first = true
                value.forEach { (rawKey, entryValue) ->
                    if (rawKey == null) return@forEach
                    if (!first) sb.append(',')
                    first = false
                    if (pretty) newline(sb, depth + 1)
                    writeString(sb, rawKey.toString())
                    sb.append(if (pretty) ": " else ":")
                    write(sb, entryValue, pretty, depth + 1)
                }
                if (pretty && !first) newline(sb, depth)
                sb.append('}')
            }
            is Iterable<*> -> {
                sb.append('[')
                var first = true
                value.forEach { entry ->
                    if (!first) sb.append(',')
                    first = false
                    if (pretty) newline(sb, depth + 1)
                    write(sb, entry, pretty, depth + 1)
                }
                if (pretty && !first) newline(sb, depth)
                sb.append(']')
            }
            is Array<*> -> write(sb, value.toList(), pretty, depth)
            else -> writeString(sb, value.toString())
        }
    }

    private fun newline(sb: StringBuilder, depth: Int) {
        sb.append('\n')
        repeat(depth) { sb.append("  ") }
    }

    private fun writeString(sb: StringBuilder, value: String) {
        sb.append('"')
        value.forEach { ch ->
            when (ch) {
                '"' -> sb.append("\\\"")
                '\\' -> sb.append("\\\\")
                '\n' -> sb.append("\\n")
                '\r' -> sb.append("\\r")
                '\t' -> sb.append("\\t")
                '\b' -> sb.append("\\b")
                '\u000C' -> sb.append("\\f")
                else -> if (ch < ' ') {
                    sb.append(String.format("\\u%04x", ch.code))
                } else {
                    sb.append(ch)
                }
            }
        }
        sb.append('"')
    }
}
