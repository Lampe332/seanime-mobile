// geschrieben nach: Aniyomi-Plan Abschnitt 5 (SourceCalls, Phase 0 nur sources und search)
package com.seanime.coreaniyomi.host

import eu.kanade.tachiyomi.animesource.AnimeCatalogueSource
import eu.kanade.tachiyomi.animesource.AnimeSource
import eu.kanade.tachiyomi.animesource.ConfigurableAnimeSource
import eu.kanade.tachiyomi.animesource.model.SAnime

/** The calls a source answers; every answer is a JSON string. */
object SourceCalls {
    fun wire(pkg: String, source: AnimeSource) = WireSource(
        id = source.id.toString(),
        name = source.name,
        lang = source.lang,
        pkg = pkg,
        configurable = source is ConfigurableAnimeSource,
    )

    /** All loaded sources, or those of one package */
    fun sources(extensions: Collection<LoadedExtension>, argsJson: String): String {
        val args = HostRuntime.json.decodeFromString<WireSourcesArgs>(argsJson.ifBlank { "{}" })
        val list = extensions.filter { args.pkg == null || it.pkg == args.pkg }
            .flatMap { ext -> ext.sources.map { wire(ext.pkg, it) } }
        return HostRuntime.json.encodeToString(list)
    }

    suspend fun search(source: AnimeSource, argsJson: String): String {
        val catalogue = source as? AnimeCatalogueSource
            ?: throw HostFailure("unsupported", "Quelle ${source.id} kann nicht suchen")
        val args = HostRuntime.json.decodeFromString<WireSearchArgs>(argsJson.ifBlank { "{}" })
        val page = catalogue.getSearchAnime(args.page, args.query, catalogue.getFilterList())
        return HostRuntime.json.encodeToString(WireAnimePage(page.animes.map(::wire), page.hasNextPage))
    }

    private fun wire(anime: SAnime) = WireAnime(
        url = anime.url,
        title = anime.title,
        thumbnail = anime.thumbnail_url,
        memo = anime.memo.takeIf { it.isNotEmpty() }?.toString(),
    )
}
