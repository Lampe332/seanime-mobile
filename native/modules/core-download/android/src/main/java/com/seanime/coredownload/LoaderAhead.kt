// geschrieben nach: eigenen Messungen vom 01.01.2027 (D:\SNB\464\PLAN.md, Runde 4: viele Quellen bremsen je Verbindung), RFC 9110 §15.5 und §10.2.3, Android-Doku HttpURLConnection; kein Server-Quelltext
package com.seanime.coredownload

import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.util.concurrent.atomic.AtomicInteger

/** The source answered with something that is not the part */
internal class Refused(val status: Int, val retryAfter: String? = null) : RuntimeException("HTTP $status")

/**
 * Loads the next parts of a run side by side, each into a file of its own, while the run joins them in their order (no
 * Android in this file). Many sources slow down every single connection, several at once are as fast as the line.
 * A part gets one try here: one that did not come is the run's own, with its pauses and tries (LoaderParts.kt). A source
 * that asks for fewer requests gets half as many at once and a moment of quiet.
 */
internal class LoaderAhead(
    private val count: Int,
    /** Whether a part may come ahead. A plain whole file goes on from its bytes on disk, and the small hosts of subtitles refuse several at once */
    private val may: (Int) -> Boolean,
    private val place: (Int) -> File,
    private val load: (index: Int, into: File, hold: (HttpURLConnection?) -> Unit) -> Unit,
) {
    private enum class State { LOADING, READY, MISSED }

    private val lock = Object()
    private val states = HashMap<Int, State>()
    private val open = HashMap<Int, HttpURLConnection>()
    private var at = 0
    private var width = MOST
    private var loading = 0
    private var inARow = 0
    private var quietUntil = 0L
    private var closed = false

    init {
        runs.incrementAndGet()
    }

    /** The file of the part the run stands at, as soon as it is there; null: the run loads it itself. The file is the run's to delete. */
    fun take(index: Int, halted: () -> Boolean): File? {
        var aloneSince = 0L
        var had = 0L
        val stuck = synchronized(lock) {
            at = index
            states.keys.removeAll { it < index }
            while (true) {
                start()
                val state = states[index]
                if (state == State.READY) return place(index)
                if (state != State.LOADING || halted()) {
                    states[index] = State.MISSED
                    return null
                }
                // everything else waits for this one part: when its connection hardly moves, a new one may
                val now = System.nanoTime()
                val over = loading == 1 && aloneSince != 0L && now - aloneSince > ALONE_MS * 1_000_000L
                if (over && place(index).length() - had < CRAWL_BYTES) {
                    states[index] = State.MISSED
                    break
                }
                if (loading > 1) {
                    aloneSince = 0L
                } else if (over || aloneSince == 0L) {
                    aloneSince = now
                    had = place(index).length()
                }
                lock.wait(200L)
            }
            open[index]
        }
        if (stuck != null) end(stuck)
        return null
    }

    /** Ends what still loads and removes what nobody took */
    fun close() {
        val left = synchronized(lock) {
            if (!closed) runs.decrementAndGet()
            closed = true
            states.filterValues { it == State.READY }.keys.filter { it > at }.forEach {
                place(it).delete()
                states[it] = State.MISSED
            }
            open.values.toList()
        }
        for (connection in left) end(connection)
    }

    private fun end(connection: HttpURLConnection) {
        try {
            connection.disconnect()
        } catch (ignored: Exception) {
        }
    }

    private fun start() {
        if (closed || System.nanoTime() < quietUntil) return
        var near = 0
        for (index in at until count) {
            // two episodes at the same time often have the same source: they share what one may open
            if (loading >= (if (runs.get() > 1) minOf(width, MOST_BESIDE) else width)) return
            if (!may(index)) continue
            // the parts that wait for their turn take room on the disk: no more of them than this
            near += 1
            if (near > 2 * MOST) return
            if (index in states) continue
            states[index] = State.LOADING
            loading += 1
            Thread({ work(index) }, "download-part").start()
        }
    }

    private fun hold(index: Int, connection: HttpURLConnection?) {
        val late = synchronized(lock) {
            if (connection == null) open.remove(index) else open[index] = connection
            closed
        }
        if (late && connection != null) throw IOException("the run has ended")
    }

    private fun work(index: Int) {
        val problem = try {
            load(index, place(index)) { hold(index, it) }
            null
        } catch (error: Exception) {
            error
        }
        synchronized(lock) {
            open.remove(index)
            loading -= 1
            val wanted = problem == null && !closed && states[index] == State.LOADING
            if (!wanted) place(index).delete()
            if (states[index] == State.LOADING) states[index] = if (wanted) State.READY else State.MISSED
            if (problem == null) {
                inARow += 1
                if (inARow % MORE_AFTER == 0 && width < MOST) width += 1
            } else {
                inARow = 0
                val busy = problem is Refused && sourcePause(problem.status, -1L, 0) >= 0L
                if (!busy) {
                    width = maxOf(1, width - 1)
                } else if (System.nanoTime() >= quietUntil) {
                    // the others that were on their way get the same answer: it counts once
                    width = maxOf(1, width / 2)
                    quietUntil = System.nanoTime() + QUIET_MS * 1_000_000L
                }
            }
            start()
            lock.notifyAll()
        }
    }

    companion object {
        /** At once for one episode: eight were hardly faster, and some sources refuse them */
        const val MOST = 6

        /** The same while another episode loads */
        private const val MOST_BESIDE = 4
        private val runs = AtomicInteger()
        private const val MORE_AFTER = 20
        private const val QUIET_MS = 5_000L

        /** A part that is the only one still loading and brings less than this in that time is asked for anew by the run */
        private const val ALONE_MS = 30_000L
        private const val CRAWL_BYTES = 128L * 1024L
    }
}
