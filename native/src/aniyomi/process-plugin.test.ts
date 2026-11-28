import { describe, expect, it } from "vitest"
// the config plugin is CommonJS (plugins/), tested here because vitest only runs src/**
import plugin from "../../plugins/with-aniyomi-process"

const { addAniyomiProcessGuard } = plugin as unknown as { addAniyomiProcessGuard: (src: string) => string }

// shape of the MainApplication.kt that expo prebuild (SDK 58) writes, after with-safe-network and expo-font
const MAIN_APPLICATION = `package com.seanime.app.nativeapp
import com.facebook.react.common.assets.ReactFontManager

import android.app.Application
import android.content.res.Configuration

import com.facebook.react.ReactApplication

class MainApplication : Application(), ReactApplication {

  override fun onCreate() {
    super.onCreate()
    // @generated begin xml-fonts-init - expo prebuild (DO NOT MODIFY)
    ReactFontManager.getInstance().addCustomFont(this, "Inter", R.font.xml_inter)
    // @generated end xml-fonts-init
    loadReactNative(this)
    ApplicationLifecycleDispatcher.onApplicationCreate(this)
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    ApplicationLifecycleDispatcher.onConfigurationChanged(this, newConfig)
  }
}
`

describe("with-aniyomi-process", () => {
    it("returns right after super.onCreate() and super.onConfigurationChanged() in the host process", () => {
        const out = addAniyomiProcessGuard(MAIN_APPLICATION)
        expect(out).toMatch(/super\.onCreate\(\)\n {4}if \(isAniyomiProcess\(\)\) return/)
        expect(out).toMatch(/super\.onConfigurationChanged\(newConfig\)\n {4}if \(isAniyomiProcess\(\)\) return/)
        expect(out.indexOf("if (isAniyomiProcess()) return")).toBeLessThan(out.indexOf("ReactFontManager.getInstance()"))
    })

    it("adds the process check with the Build import", () => {
        const out = addAniyomiProcessGuard(MAIN_APPLICATION)
        expect(out).toContain("import android.os.Build")
        expect(out.match(/^import android\.app\.Application/gm)).toHaveLength(1)
        expect(out).toContain("private fun isAniyomiProcess(): Boolean {")
        expect(out).toContain("if (Build.VERSION.SDK_INT >= 28) Application.getProcessName()")
        expect(out).toContain(`runCatching { java.io.File("/proc/self/cmdline").readText().trim('\\u0000', ' ') }.getOrDefault("")`)
        expect(out).toContain(`return name.endsWith(":aniyomi")`)
        expect(out.indexOf("private fun isAniyomiProcess()")).toBeGreaterThan(out.indexOf("class MainApplication"))
    })

    it("is applied once", () => {
        const once = addAniyomiProcessGuard(MAIN_APPLICATION)
        expect(addAniyomiProcessGuard(once)).toBe(once)
    })

    it("refuses a MainApplication it does not know", () => {
        expect(() => addAniyomiProcessGuard("package x\nclass Other\n")).toThrow(/unexpected MainApplication/)
        expect(() => addAniyomiProcessGuard(MAIN_APPLICATION.replace("    super.onCreate()\n", ""))).toThrow(/unexpected MainApplication/)
    })
})
