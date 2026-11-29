import java.security.KeyStore
import java.security.MessageDigest
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// Neutral test manga extension for the Aniyomi self test (docs: Seanime_Aniyomi_Erweiterungen_Plan.md 11.6).
// testExtensionMangaApk writes build/dist/test-extension-manga.apk and build/dist/test-extension-manga.sha256
// (certificate SHA-256) for ../test-server. Signed with the throwaway key of ../test-extension (same fingerprint).
plugins {
    id("com.android.application") version "9.2.1"
    id("org.jetbrains.kotlin.android") version "2.4.0"
}

// -PtestVariant=v2 builds versionCode 2 / 1.5.2 (same package and key, update case); -PtestVariant=old builds com.seanime.testext.manga.old with lib 1.3 (too old); -PtestVariant=wrongkind builds
// com.seanime.testext.manga.wrongkind (lib 1.5, listed with an anime lib in the test repo). Output: test-extension-manga[-variant].apk
val variant = (findProperty("testVariant") as String?) ?: "main"
require(variant in setOf("main", "v2", "old", "wrongkind")) { "testVariant must be main, v2, old or wrongkind" }
val outName = if (variant == "main") "test-extension-manga" else "test-extension-manga-$variant"
val keystoreFile = file("../test-extension/signing/test-extension.jks")
val keystorePassword = "test-extension"
val keyAliasName = "test-extension"

if (!keystoreFile.exists()) {
    keystoreFile.parentFile.mkdirs()
    val exe = if (System.getProperty("os.name").startsWith("Windows")) "keytool.exe" else "keytool"
    val keytool = File(System.getProperty("java.home"), "bin/$exe")
    val process = ProcessBuilder(
        keytool.path, "-genkeypair", "-keystore", keystoreFile.path, "-storetype", "PKCS12",
        "-storepass", keystorePassword, "-keypass", keystorePassword, "-alias", keyAliasName,
        "-keyalg", "RSA", "-keysize", "2048", "-validity", "3650", "-dname", "CN=Seanime Test Extension",
    ).inheritIO().start()
    check(process.waitFor() == 0) { "keytool failed" }
}

android {
    namespace = "com.seanime.testext.manga"
    compileSdk = 37

    defaultConfig {
        applicationId = if (variant == "main" || variant == "v2") "com.seanime.testext.manga" else "com.seanime.testext.manga.$variant"
        minSdk = 24
        targetSdk = 36
        versionCode = if (variant == "v2") 2 else 1
        // Lib version 1.5 from the versionName prefix, as MangaExtensionLoader reads it
        versionName = when (variant) { "old" -> "1.3.0"; "v2" -> "1.5.2"; else -> "1.5.1" }
    }

    signingConfigs {
        create("test") {
            storeFile = keystoreFile
            storePassword = keystorePassword
            keyAlias = keyAliasName
            keyPassword = keystorePassword
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("test")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        buildConfig = false
    }

    lint {
        checkReleaseBuilds = false
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

dependencies {
    // Everything comes from the host process at run time, like in real extensions.
    compileOnly(files("../android/build/generated/aniyomi-host/api/aniyomi-host-api.jar"))
    compileOnly("org.jetbrains.kotlin:kotlin-stdlib:2.4.0")
    compileOnly("com.squareup.okhttp3:okhttp:5.4.0")
    compileOnly("org.jsoup:jsoup:1.22.2")
}

tasks.register("testExtensionMangaApk") {
    dependsOn("assembleRelease")
    val apkDir = layout.buildDirectory.dir("outputs/apk/release")
    val dist = layout.buildDirectory.dir("dist")
    doLast {
        val apk = apkDir.get().asFile.listFiles { f -> f.extension == "apk" }?.singleOrNull()
            ?: error("no single release APK in ${apkDir.get().asFile}")
        val out = dist.get().asFile.apply { mkdirs() }
        apk.copyTo(File(out, "$outName.apk"), overwrite = true)
        val store = KeyStore.getInstance("PKCS12").apply {
            keystoreFile.inputStream().use { load(it, keystorePassword.toCharArray()) }
        }
        val cert = store.getCertificate(keyAliasName).encoded
        val fingerprint = MessageDigest.getInstance("SHA-256").digest(cert).joinToString("") { "%02x".format(it) }
        File(out, "$outName.sha256").writeText(fingerprint + "\n")
        println("$outName ${apk.length()} bytes, fingerprint $fingerprint")
    }
}
