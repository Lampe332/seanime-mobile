# Upstream: Aniyomi-Hostbibliothek

Quelle: Aniyomi (Apache-2.0), Commit `97414446b8a95994c72dd33c41c971a89d4d25b8`.
Lizenztext: `licenses/aniyomi-LICENSE.txt`. Jede kopierte Datei trägt oben Herkunft und Lizenz.

Die Klassen laufen nur im Host-Dex (`assets/aniyomi-host.jar`, Prozess `:aniyomi`), nie im App-Dex.
`api/aniyomi-host-api.jar` dient nur zum Kompilieren.

## Kopierte Dateien (57 + ChildFirstPathClassLoader)

| Upstream-Pfad | Ziel unter `host/src/main/java/` |
|---|---|
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/AnimeCatalogueSource.kt` | `eu/kanade/tachiyomi/animesource/AnimeCatalogueSource.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/AnimeSource.kt` | `eu/kanade/tachiyomi/animesource/AnimeSource.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/AnimeSourceFactory.kt` | `eu/kanade/tachiyomi/animesource/AnimeSourceFactory.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/ConfigurableAnimeSource.kt` | `eu/kanade/tachiyomi/animesource/ConfigurableAnimeSource.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/model/AnimeFilter.kt` | `eu/kanade/tachiyomi/animesource/model/AnimeFilter.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/model/AnimeFilterList.kt` | `eu/kanade/tachiyomi/animesource/model/AnimeFilterList.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/model/AnimeRelation.kt` | `eu/kanade/tachiyomi/animesource/model/AnimeRelation.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/model/AnimesPage.kt` | `eu/kanade/tachiyomi/animesource/model/AnimesPage.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/model/AnimeUpdateStrategy.kt` | `eu/kanade/tachiyomi/animesource/model/AnimeUpdateStrategy.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/model/FetchType.kt` | `eu/kanade/tachiyomi/animesource/model/FetchType.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/model/Hoster.kt` | `eu/kanade/tachiyomi/animesource/model/Hoster.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/model/HttpServer.kt` | `eu/kanade/tachiyomi/animesource/model/HttpServer.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/model/SAnime.kt` | `eu/kanade/tachiyomi/animesource/model/SAnime.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/model/SAnimeEpisodeUpdate.kt` | `eu/kanade/tachiyomi/animesource/model/SAnimeEpisodeUpdate.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/model/SAnimeImpl.kt` | `eu/kanade/tachiyomi/animesource/model/SAnimeImpl.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/model/SAnimeSeasonUpdate.kt` | `eu/kanade/tachiyomi/animesource/model/SAnimeSeasonUpdate.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/model/SEpisode.kt` | `eu/kanade/tachiyomi/animesource/model/SEpisode.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/model/SEpisodeImpl.kt` | `eu/kanade/tachiyomi/animesource/model/SEpisodeImpl.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/model/ThumbnailInfo.kt` | `eu/kanade/tachiyomi/animesource/model/ThumbnailInfo.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/model/Video.kt` | `eu/kanade/tachiyomi/animesource/model/Video.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/online/AnimeHttpSource.kt` | `eu/kanade/tachiyomi/animesource/online/AnimeHttpSource.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/online/ParsedAnimeHttpSource.kt` | `eu/kanade/tachiyomi/animesource/online/ParsedAnimeHttpSource.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/online/ResolvableAnimeSource.kt` | `eu/kanade/tachiyomi/animesource/online/ResolvableAnimeSource.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/UnmeteredSource.kt` | `eu/kanade/tachiyomi/animesource/UnmeteredSource.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/utils/Preferences.kt` | `eu/kanade/tachiyomi/animesource/utils/Preferences.kt` |
| `source-api/src/androidMain/kotlin/eu/kanade/tachiyomi/animesource/PreferenceScreen.kt` | `eu/kanade/tachiyomi/animesource/PreferenceScreen.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/util/JsonExtensions.kt` | `eu/kanade/tachiyomi/util/JsonExtensions.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/util/JsoupExtensions.kt` | `eu/kanade/tachiyomi/util/JsoupExtensions.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/util/VideoInfo.kt` | `eu/kanade/tachiyomi/util/VideoInfo.kt` |
| `source-api/src/androidMain/kotlin/eu/kanade/tachiyomi/util/RxExtension.kt` | `eu/kanade/tachiyomi/util/RxExtension.kt` |
| `core/common/src/main/java/eu/kanade/tachiyomi/network/AndroidCookieJar.kt` | `eu/kanade/tachiyomi/network/AndroidCookieJar.kt` |
| `core/common/src/main/java/eu/kanade/tachiyomi/network/DohProviders.kt` | `eu/kanade/tachiyomi/network/DohProviders.kt` |
| `core/common/src/main/java/eu/kanade/tachiyomi/network/HttpException.kt` | `eu/kanade/tachiyomi/network/HttpException.kt` |
| `core/common/src/main/java/eu/kanade/tachiyomi/network/interceptor/CloudflareInterceptor.kt` | `eu/kanade/tachiyomi/network/interceptor/CloudflareInterceptor.kt` |
| `core/common/src/main/java/eu/kanade/tachiyomi/network/interceptor/RateLimitInterceptor.kt` | `eu/kanade/tachiyomi/network/interceptor/RateLimitInterceptor.kt` |
| `core/common/src/main/java/eu/kanade/tachiyomi/network/interceptor/SpecificHostRateLimitInterceptor.kt` | `eu/kanade/tachiyomi/network/interceptor/SpecificHostRateLimitInterceptor.kt` |
| `core/common/src/main/java/eu/kanade/tachiyomi/network/interceptor/UncaughtExceptionInterceptor.kt` | `eu/kanade/tachiyomi/network/interceptor/UncaughtExceptionInterceptor.kt` |
| `core/common/src/main/java/eu/kanade/tachiyomi/network/interceptor/UserAgentInterceptor.kt` | `eu/kanade/tachiyomi/network/interceptor/UserAgentInterceptor.kt` |
| `core/common/src/main/java/eu/kanade/tachiyomi/network/interceptor/WebViewInterceptor.kt` | `eu/kanade/tachiyomi/network/interceptor/WebViewInterceptor.kt` |
| `core/common/src/main/java/eu/kanade/tachiyomi/network/JavaScriptEngine.kt` | `eu/kanade/tachiyomi/network/JavaScriptEngine.kt` |
| `core/common/src/main/java/eu/kanade/tachiyomi/network/NetworkHelper.kt` | `eu/kanade/tachiyomi/network/NetworkHelper.kt` |
| `core/common/src/main/java/eu/kanade/tachiyomi/network/NetworkPreferences.kt` | `eu/kanade/tachiyomi/network/NetworkPreferences.kt` |
| `core/common/src/main/java/eu/kanade/tachiyomi/network/OkHttpExtensions.kt` | `eu/kanade/tachiyomi/network/OkHttpExtensions.kt` |
| `core/common/src/main/java/eu/kanade/tachiyomi/network/ProgressListener.kt` | `eu/kanade/tachiyomi/network/ProgressListener.kt` |
| `core/common/src/main/java/eu/kanade/tachiyomi/network/ProgressResponseBody.kt` | `eu/kanade/tachiyomi/network/ProgressResponseBody.kt` |
| `core/common/src/main/java/eu/kanade/tachiyomi/network/Requests.kt` | `eu/kanade/tachiyomi/network/Requests.kt` |
| `core/common/src/main/java/eu/kanade/tachiyomi/util/system/DeviceUtil.kt` | `eu/kanade/tachiyomi/util/system/DeviceUtil.kt` |
| `core/common/src/main/java/eu/kanade/tachiyomi/util/system/WebViewUtil.kt` | `eu/kanade/tachiyomi/util/system/WebViewUtil.kt` |
| `core/common/src/main/java/eu/kanade/tachiyomi/util/system/ToastExtensions.kt` | `eu/kanade/tachiyomi/util/system/ToastExtensions.kt` |
| `core/common/src/main/java/tachiyomi/core/common/util/system/LogcatExtensions.kt` | `tachiyomi/core/common/util/system/LogcatExtensions.kt` |
| `core/common/src/main/java/tachiyomi/core/common/util/lang/CoroutinesExtensions.kt` | `tachiyomi/core/common/util/lang/CoroutinesExtensions.kt` |
| `core/common/src/main/java/tachiyomi/core/common/util/lang/RxCoroutineBridge.kt` | `tachiyomi/core/common/util/lang/RxCoroutineBridge.kt` |
| `core/common/src/main/java/tachiyomi/core/common/preference/Preference.kt` | `tachiyomi/core/common/preference/Preference.kt` |
| `core/common/src/main/java/tachiyomi/core/common/preference/PreferenceStore.kt` | `tachiyomi/core/common/preference/PreferenceStore.kt` |
| `core/common/src/main/java/tachiyomi/core/common/preference/AndroidPreference.kt` | `tachiyomi/core/common/preference/AndroidPreference.kt` |
| `core/common/src/main/java/tachiyomi/core/common/preference/AndroidPreferenceStore.kt` | `tachiyomi/core/common/preference/AndroidPreferenceStore.kt` |
| `core/common/src/main/java/mihon/core/common/extensions/JsonObject.kt` | `mihon/core/common/extensions/JsonObject.kt` |
| `app/src/main/java/eu/kanade/tachiyomi/util/system/ChildFirstPathClassLoader.kt` | `com/seanime/coreaniyomi/host/ChildFirstPathClassLoader.kt` |

## Manga-Schnittstelle (Lauf M.1, 18 Dateien, Commit `97414446b8a95994c72dd33c41c971a89d4d25b8`)

Liste per `find source-api/src -path '*eu/kanade/tachiyomi/source/*'`; commonMain-`PreferenceScreen.kt` (nur `expect`) entfällt.

| Upstream-Pfad | Ziel unter `host/src/main/java/` |
|---|---|
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/source/CatalogueSource.kt` | `eu/kanade/tachiyomi/source/CatalogueSource.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/source/ConfigurableSource.kt` | `eu/kanade/tachiyomi/source/ConfigurableSource.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/source/MangaSource.kt` | `eu/kanade/tachiyomi/source/MangaSource.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/source/model/Filter.kt` | `eu/kanade/tachiyomi/source/model/Filter.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/source/model/FilterList.kt` | `eu/kanade/tachiyomi/source/model/FilterList.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/source/model/MangasPage.kt` | `eu/kanade/tachiyomi/source/model/MangasPage.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/source/model/Page.kt` | `eu/kanade/tachiyomi/source/model/Page.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/source/model/SChapter.kt` | `eu/kanade/tachiyomi/source/model/SChapter.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/source/model/SChapterImpl.kt` | `eu/kanade/tachiyomi/source/model/SChapterImpl.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/source/model/SManga.kt` | `eu/kanade/tachiyomi/source/model/SManga.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/source/model/SMangaImpl.kt` | `eu/kanade/tachiyomi/source/model/SMangaImpl.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/source/model/UpdateStrategy.kt` | `eu/kanade/tachiyomi/source/model/UpdateStrategy.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/source/online/HttpSource.kt` | `eu/kanade/tachiyomi/source/online/HttpSource.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/source/online/ParsedHttpSource.kt` | `eu/kanade/tachiyomi/source/online/ParsedHttpSource.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/source/online/ResolvableSource.kt` | `eu/kanade/tachiyomi/source/online/ResolvableSource.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/source/SourceFactory.kt` | `eu/kanade/tachiyomi/source/SourceFactory.kt` |
| `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/source/UnmeteredSource.kt` | `eu/kanade/tachiyomi/source/UnmeteredSource.kt` |
| `source-api/src/androidMain/kotlin/eu/kanade/tachiyomi/source/PreferenceScreen.kt` | `eu/kanade/tachiyomi/source/PreferenceScreen.kt` |

## Änderungen (Zeile 3 der Datei nennt sie)

- `ChildFirstPathClassLoader.kt`: Paket auf `com.seanime.coreaniyomi.host`.
- `AnimeFilterList.kt`, `source/model/FilterList.kt`: `@Stable` (Compose) entfernt.
- `PreferenceScreen.kt` (beide Pakete), `RxExtension.kt`: androidMain-Fassung, Schlüsselwort `actual` entfernt (kein KMP).
- `ToastExtensions.kt`: Überladung mit `StringResource` (moko) entfernt.
- `CloudflareInterceptor.kt`, `WebViewInterceptor.kt`: `MR.strings` durch die englischen Texte ersetzt.
- `eu/kanade/tachiyomi/source/Source.kt, model/SMangaUpdate.kt`: neu aus Mihon source-api, Commit 824efae44a98910e7000b860d79bba7617068da3 (extensions-lib 1.6); Source erbt von MangaSource
- `eu/kanade/tachiyomi/source/MangaSource.kt, CatalogueSource.kt`: getMangaUpdate (Vorgabe über getMangaDetails/getChapterList); CatalogueSource erbt von Source
- `eu/kanade/tachiyomi/source/model/SManga.kt, SMangaImpl.kt, SChapter.kt, SChapterImpl.kt`: memo (extensions-lib 1.6)
- `eu/kanade/tachiyomi/source/online/HttpSource.kt`: getHomeUrl; die elf Request-/Parse-Helfer offen statt abstrakt, wie in Mihon

## Eigene Dateien (`com/seanime/coreaniyomi/host/`)

`HostEntry.kt`, `HostRuntime.kt`, `HostBinder.kt`, `ExtensionLoader.kt`, `SourceCalls.kt`, `Wire.kt`
(Kopfzeile „geschrieben nach: …“).

## Abhängigkeiten

Wie Plan 10.2, zusätzlich `com.squareup.logcat:logcat:0.1` (Aniyomi `core/common` hat `api(libs.logcat)`;
`HttpServer.kt` und `LogcatExtensions.kt` brauchen es). Lizenzen: `licenses/<name>-LICENSE.txt`.
