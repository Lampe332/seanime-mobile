import React from "react"
import { type DiscoverLook, discoverLook } from "@/features/discover/logic/discover-look"


/** The part "discover" as DiscoverPhone read it (its one switch point); the rows and cards take their slots from here */
export const DiscoverLookContext = React.createContext<DiscoverLook>(discoverLook("classic"))
export const useDiscoverLook = () => React.useContext(DiscoverLookContext)
