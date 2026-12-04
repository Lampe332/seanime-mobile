import { atom } from "jotai"
import React from "react"
import type { View } from "react-native"

/*
 * 4.6.0 UI plan, package 0: the prototype of glass level B (expo-blur), switched only on the building-blocks page and
 * off by default, so Classic stays as it is. bar: the phone bar blurs the pages behind it; scrim: a sheet's backdrop
 * is the light scrim (40 % instead of 80 %) over a blur of the pages. Not kept between starts.
 * Package 1: the user's own glass setting is glassLevelAtom (ui-settings.ts, stored, default off). These two stay the
 * building-blocks page's preview switches for level B until package 2 lets that setting drive the bar and the scrim.
 */
export const glassProtoBarAtom = atom(false)
export const glassProtoScrimAtom = atom(false)

/** The pages' BlurTargetView while a prototype switch is on (main layout), the source every prototype BlurView reads */
export type GlassProtoTarget = React.ComponentRef<typeof View>
export const glassProtoTarget = React.createRef<GlassProtoTarget>()
