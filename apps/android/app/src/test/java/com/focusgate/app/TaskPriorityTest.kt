package com.focusgate.app

import com.focusgate.app.policy.RemoteAgentSyncClient
import com.focusgate.app.policy.TaskPriority
import java.net.ServerSocket
import kotlin.concurrent.thread
import java.io.IOException
import java.net.InetSocketAddress
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Test

class TaskPriorityTest {
    private val client = RemoteAgentSyncClient()

    @Test fun writesUseServerVersionAndNeverRetryAConflict() {
        val requests = mutableListOf<Pair<String?, String>>()
        val server = ServerSocket().apply {
            bind(InetSocketAddress("127.0.0.1", 0))
            soTimeout = 10000
        }
        val worker = thread(isDaemon = true) {
            repeat(2) { index ->
                server.accept().use { socket ->
                    socket.soTimeout = 5000
                    val reader = socket.getInputStream().bufferedReader()
                    val headers = generateSequence { reader.readLine() }.takeWhile { it.isNotEmpty() }.toList()
                    fun header(name: String) = headers.first { it.startsWith("$name:", true) }.substringAfter(':').trim()
                    val body = CharArray(header("Content-Length").toInt()) { reader.read().toChar() }
                    requests.add(header("Authorization") to String(body))
                    val response = """{"priority":{"taskId":"t1","version":5}}"""
                    val status = if (index == 0) "200 OK" else "409 Conflict"
                    socket.getOutputStream().write(
                        "HTTP/1.1 $status\r\nConnection: close\r\nContent-Length: ${response.length}\r\n\r\n$response".toByteArray()
                    )
                }
            }
        }
        try {
            val base = "http://127.0.0.1:${server.localPort}/"
            assertEquals(TaskPriority("t1", 5), client.setTaskPriority(base, "test", "t1", 4))
            assertThrows(IOException::class.java) { client.setTaskPriority(base, "test", null, 4) }
            worker.join(5000)
            assertEquals(listOf(
                "Bearer test" to """{"taskId":"t1","expectedVersion":4}""",
                "Bearer test" to """{"taskId":null,"expectedVersion":4}""",
            ), requests)
        } finally {
            server.close()
        }
    }

    @Test fun pinSurvivesMissingDailyPlan() {
        val snapshot = client.parsePlanSnapshot("""{"plan":null,"priority":{"taskId":"t1","version":8}}""")
        assertEquals(TaskPriority("t1", 8), snapshot.priority)
    }

    @Test fun unpinRetainsVersion() {
        val snapshot = client.parsePlanSnapshot("""{"plan":{"tasks":[]},"priority":{"taskId":null,"version":9}}""")
        assertEquals(TaskPriority(null, 9), snapshot.priority)
    }

    @Test fun legacyAndMalformedResponsesDisableWrites() {
        for (body in listOf("{}", """{"priority":{"version":1}}""", """{"priority":{"version":1.5,"taskId":"t"}}""")) {
            assertNull(client.parsePlanSnapshot(body).priority)
        }
    }
}
