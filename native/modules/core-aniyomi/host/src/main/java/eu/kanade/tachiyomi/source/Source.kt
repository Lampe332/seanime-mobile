// Herkunft: Mihon source-api/src/main/kotlin/eu/kanade/tachiyomi/source/Source.kt, Commit 824efae44a98910e7000b860d79bba7617068da3
// Lizenz: Apache-2.0 (Mihon)
// geändert: erbt von MangaSource; id, name, lang, getMangaUpdate, getPageList und die fetch-Vorgaben stehen dort
package eu.kanade.tachiyomi.source

import eu.kanade.tachiyomi.source.model.FilterList
import eu.kanade.tachiyomi.source.model.MangasPage

/**
 * A basic interface for creating a source (extensions-lib 1.6).
 */
interface Source : MangaSource {

    /**
     * Whether the source has support for latest updates.
     */
    val supportsLatest: Boolean

    /**
     * Returns the list of filters for the source.
     */
    fun getFilterList(): FilterList = FilterList()

    /**
     * @since tachiyomix 1.6
     */
    suspend fun getPopularManga(page: Int): MangasPage

    /**
     * @since tachiyomix 1.6
     */
    suspend fun getLatestUpdates(page: Int): MangasPage

    /**
     * @since tachiyomix 1.6
     */
    suspend fun getSearchManga(page: Int, query: String, filters: FilterList): MangasPage
}
