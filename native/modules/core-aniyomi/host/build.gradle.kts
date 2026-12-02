import java.security.MessageDigest
import java.time.LocalDateTime
import java.util.zip.ZipEntry
import java.util.zip.ZipFile
import java.util.zip.ZipOutputStream
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// Carrier APK for the Aniyomi extension host (docs: Seanime_Aniyomi_Erweiterungen_Plan.md 10.2). Only its dex, Java
// resources, library assets and native libraries are used; packageHostJar turns them into assets/aniyomi-host.jar.
plugins {
    id("com.android.application") version "9.2.1"
    id("org.jetbrains.kotlin.android") version "2.4.0"
    id("org.jetbrains.kotlin.plugin.serialization") version "2.4.0"
}

android {
    namespace = "com.seanime.coreaniyomi.hostcarrier"
    compileSdk = 37

    defaultConfig {
        applicationId = "com.seanime.coreaniyomi.hostcarrier"
        minSdk = 24
        targetSdk = 36
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = null
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        aidl = true
        buildConfig = false
    }

    // One AIDL source for app module and host (10.1 b).
    sourceSets["main"].aidl.srcDirs("../android/src/main/aidl")

    // Library resource IDs in 0x7e never collide with the app's 0x7f IDs.
    androidResources {
        additionalParameters += listOf("--package-id", "0x7e", "--allow-reserved-package-id")
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

dependencies {
    // Versions: Aniyomi gradle/libs.versions.toml and gradle/aniyomi.versions.toml (plan table 2.3).
    implementation("org.jetbrains.kotlin:kotlin-stdlib:2.4.0")
    implementation("com.squareup.logcat:logcat:0.1")
    implementation("com.squareup.okhttp3:okhttp:5.4.0")
    implementation("com.squareup.okhttp3:logging-interceptor:5.4.0")
    implementation("com.squareup.okhttp3:okhttp-brotli:5.4.0")
    implementation("com.squareup.okhttp3:okhttp-dnsoverhttps:5.4.0")
    // Lib 1.6 extensions (keiyoushi) reference okhttp3.zstd.Zstd directly.
    implementation("com.squareup.okhttp3:okhttp-zstd:5.4.0")
    implementation("com.squareup.okio:okio:3.10.2")
    implementation("org.jsoup:jsoup:1.22.2")
    implementation("io.reactivex:rxjava:1.3.8")
    implementation("com.github.mihonapp:injekt:91edab2317")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.9.0")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json-okio:1.9.0")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-protobuf:1.9.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.10.2")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    implementation("org.nanohttpd:nanohttpd:2.3.1")
    implementation("androidx.preference:preference-ktx:1.2.1")
    implementation("app.cash.quickjs:quickjs-android:0.9.2")

    // Only for testDebugUnitTest (plan 10.4 Phase 1), never part of the host jar.
    testImplementation("junit:junit:4.13.2")
}

val hostAbis = listOf("arm64-v8a", "armeabi-v7a")
val carrierApk = layout.buildDirectory.file("outputs/apk/release/aniyomi-host-release-unsigned.apk")
val kotlinClasses = layout.buildDirectory.dir("tmp/kotlin-classes/release")
val hostOutput = file("../android/build/generated/aniyomi-host")

// Fixed entry time: same input, same jar bytes.
val fixedTime: LocalDateTime = LocalDateTime.of(1980, 2, 1, 0, 0)

fun isJarEntry(name: String): Boolean {
    if (name.endsWith("/")) return false
    if (name == "AndroidManifest.xml" || name == "resources.arsc") return false
    if (name.startsWith("res/") || name.startsWith("lib/") || name.startsWith("assets/")) return false
    if (name == "META-INF/MANIFEST.MF" || name.startsWith("META-INF/com/android/")) return false
    if (name.startsWith("META-INF/") && name.indexOf('/', "META-INF/".length) < 0 &&
        (name.endsWith(".SF") || name.endsWith(".RSA") || name.endsWith(".EC"))) return false
    return true
}

fun writeZip(target: File, entries: List<Pair<String, ByteArray>>) {
    target.parentFile.mkdirs()
    ZipOutputStream(target.outputStream().buffered()).use { zip ->
        for ((name, bytes) in entries.sortedBy { it.first }) {
            val entry = ZipEntry(name)
            entry.timeLocal = fixedTime
            zip.putNextEntry(entry)
            zip.write(bytes)
            zip.closeEntry()
        }
    }
}

tasks.register("packageHostJar") {
    description = "Packs the carrier APK into assets/aniyomi-host.jar, its sha256, library assets, jniLibs and the API jar."
    dependsOn("assembleRelease")
    inputs.file(carrierApk)
    outputs.dir(hostOutput)
    doLast {
        val apk = carrierApk.get().asFile
        if (!apk.isFile) throw GradleException("Carrier APK missing: $apk")
        hostOutput.deleteRecursively()
        val assetsDir = File(hostOutput, "assets")
        val jarEntries = mutableListOf<Pair<String, ByteArray>>()
        ZipFile(apk).use { zip ->
            for (entry in zip.entries().toList().sortedBy { it.name }) {
                val name = entry.name
                if (entry.isDirectory) continue
                val bytes = zip.getInputStream(entry).use { it.readBytes() }
                when {
                    // ART profile AGP writes for the carrier itself: not a library asset, useless for DexClassLoader, and
                    // the app APK has its own assets/dexopt/baseline.prof(m).
                    name.startsWith("assets/dexopt/") -> Unit
                    name.startsWith("assets/") -> {
                        val rel = name.removePrefix("assets/")
                        if (rel == "aniyomi-host.jar" || rel == "aniyomi-host.sha256") {
                            throw GradleException("Library asset $name collides with the host jar name.")
                        }
                        File(assetsDir, rel).apply { parentFile.mkdirs(); writeBytes(bytes) }
                    }
                    name.startsWith("lib/") -> {
                        val parts = name.split('/')
                        if (parts.size == 3 && parts[1] in hostAbis) {
                            File(hostOutput, "jniLibs/${parts[1]}/${parts[2]}").apply { parentFile.mkdirs(); writeBytes(bytes) }
                        }
                    }
                    isJarEntry(name) -> jarEntries += name to bytes
                }
            }
        }
        if (jarEntries.none { it.first.matches(Regex("classes\\d*\\.dex")) }) throw GradleException("Carrier APK has no classes*.dex.")
        val jar = File(assetsDir, "aniyomi-host.jar")
        writeZip(jar, jarEntries)
        val sha = MessageDigest.getInstance("SHA-256").digest(jar.readBytes()).joinToString("") { "%02x".format(it) }
        File(assetsDir, "aniyomi-host.sha256").writeText(sha)

        // compileOnly API for the test extension, never shipped.
        val classesRoot = kotlinClasses.get().asFile
        val apiRoot = File(classesRoot, "eu/kanade/tachiyomi")
        val apiEntries = if (apiRoot.isDirectory) {
            apiRoot.walkTopDown().filter { it.isFile }.map { it.relativeTo(classesRoot).invariantSeparatorsPath to it.readBytes() }.toList()
        } else {
            emptyList()
        }
        writeZip(File(hostOutput, "api/aniyomi-host-api.jar"), apiEntries)
        logger.lifecycle("aniyomi-host.jar ${jar.length()} bytes, sha256 $sha")
    }
}
