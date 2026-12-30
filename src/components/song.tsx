import * as React from "react"
import { motion } from "motion/react"
import { AudioLines, Check, Loader2, Pause, Play, Plus, RotateCcw } from "lucide-react"

import {
  activity,
  ActivityButton,
  ActivityCollapse,
  ActivityCompact,
  ActivityExpanded,
  ActivityGlyph,
  ActivityReveal,
  ActivityShared,
  ActivityTrigger,
  createActivityState,
  useActivityState,
} from "@/src/components/ui/activity"

export type FeatureMetadata = {
  id?: string
  name: string
  category?: string
  badge?: string
  tags?: string[]
  description?: string
  deducting_amount?: number
  image?: string
  loading_messages?: string[]
  shaderColors?: string[]
}

export type PlayerFeature = {
  id: string
  metadata: FeatureMetadata
  data?: string
}

export type SongActivityState = {
  feature: PlayerFeature | null
  loading: boolean
  error: string | null
  onReset?: () => void
}

export const songState = createActivityState<SongActivityState>({
  feature: null,
  loading: true,
  error: null,
  onReset: undefined,
})

const EQUALIZER = [0.9, 1.3, 0.7, 1.1]

function Rings({ large }: { large: boolean }) {
  return (
    <ActivityShared
      name="art"
      radius={999}
      className={`relative grid shrink-0 place-items-center ${large ? "size-20" : "size-9"}`}
    >
      {[0, 1, 2].map((index) => (
        <motion.span
          key={index}
          className="absolute inset-0 rounded-full border border-white/40"
          animate={{ scale: [1, large ? 1.65 : 1.28], opacity: [0.6, 0] }}
          transition={{ duration: 1.8, repeat: Infinity, delay: index * 0.6, ease: "easeOut" }}
        />
      ))}
      <span className="relative grid size-full place-items-center rounded-full bg-[radial-gradient(circle_at_32%_24%,rgb(255_255_255/32%),rgb(255_255_255/7%)_38%,#0a0a0d_74%,#000000_100%)] text-white ring-1 ring-white/20 shadow-[inset_0_1px_1px_rgb(255_255_255/55%),inset_0_-2px_6px_rgb(0_0_0/90%),0_6px_16px_rgb(0_0_0/55%)]">
        <AudioLines className={large ? "size-8" : "size-4"} aria-hidden />
      </span>
    </ActivityShared>
  )
}

function Cover({ large }: { large: boolean }) {
  return (
    <ActivityShared
      name="art"
      radius={large ? 18 : 10}
      className={`shrink-0 overflow-hidden ring-1 ring-white/20 shadow-[0_8px_20px_rgb(0_0_0/60%),inset_0_1px_0_rgb(255_255_255/45%)] ${large ? "size-20" : "size-9"}`}
    >
      <span
        aria-hidden
        className="relative grid size-full place-items-center bg-[radial-gradient(circle_at_28%_22%,#34343b_0%,#111114_48%,#030304_100%)]"
      >
        <span className="size-[68%] rounded-full border border-white/12 bg-[radial-gradient(circle_at_50%_50%,#050506_0%,#050506_28%,rgb(255_255_255/12%)_30%,#0b0b0e_46%,rgb(255_255_255/6%)_64%,#060608_100%)]" />
        <span className="absolute size-[18%] rounded-full bg-gradient-to-b from-white/75 to-white/20 ring-1 ring-black/60" />
        <span className="absolute inset-0 bg-[linear-gradient(135deg,rgb(255_255_255/28%)_0%,rgb(255_255_255/4%)_34%,transparent_54%)]" />
      </span>
    </ActivityShared>
  )
}

function Equalizer() {
  return (
    <span className="flex h-4 items-center gap-[3px] text-white/90" aria-hidden>
      {EQUALIZER.map((speed, index) => (
        <motion.span
          key={index}
          className="h-full w-[3px] rounded-full bg-current"
          animate={{ scaleY: [0.3, 1, 0.45, 0.8, 0.3] }}
          transition={{ duration: speed, repeat: Infinity, ease: "easeInOut" }}
        />
      ))}
    </span>
  )
}

export function SongActivity() {
  const { feature, loading, error, onReset } = useActivityState(songState)
  const [playing, setPlaying] = React.useState(false)
  const [saved, setSaved] = React.useState(false)

  React.useEffect(() => {
    setPlaying(false)
    setSaved(false)
  }, [feature?.id])

  const title = feature ? feature.metadata.name : loading ? "Loading…" : "Select a feature"
  const subtitle = feature?.metadata.category

  return (
    <>
      <ActivityGlyph label={title}>
        {feature ? <Cover large={false} /> : <Rings large={false} />}
      </ActivityGlyph>

      <ActivityCompact className="pr-2.5">
        <ActivityTrigger className="min-w-0">
          {feature ? <Cover large={false} /> : <Rings large={false} />}
          <ActivityShared name="title" text className="min-w-0 truncate text-sm font-medium tracking-[-0.01em] text-white">
            {title}
            {subtitle && <span className="font-normal text-white/55"> · {subtitle}</span>}
          </ActivityShared>
        </ActivityTrigger>
        <span className="ml-auto shrink-0 pl-2">
          {feature ? (
            <ActivityButton
              variant="solid"
              size="icon-sm"
              aria-label={playing ? `Pause ${title}` : `Play ${title}`}
              onClick={() => setPlaying((current) => !current)}
            >
              {loading ? (
                <Loader2 className="animate-spin" />
              ) : playing ? (
                <Pause className="fill-current" />
              ) : (
                <Play className="translate-x-px fill-current" />
              )}
            </ActivityButton>
          ) : (
            <Equalizer />
          )}
        </span>
      </ActivityCompact>

      <ActivityExpanded className="gap-4 p-1.5">
        {feature ? (
          <>
            <div className="flex items-center gap-4">
              <Cover large />
              <span className="flex min-w-0 flex-col gap-0.5">
                <ActivityShared name="title" text className="truncate text-lg font-medium tracking-[-0.015em] text-white">
                  {title}
                </ActivityShared>
                {subtitle && <span className="truncate text-sm text-white/60">{subtitle}</span>}
                {error && <span className="text-xs text-red-300">{error}</span>}
              </span>
              <span className="ml-auto self-start">
                <ActivityCollapse />
              </span>
            </div>
            {feature.metadata.description && (
              <ActivityReveal>
                <p className="text-xs leading-relaxed text-white/65">{feature.metadata.description}</p>
              </ActivityReveal>
            )}
            <ActivityReveal className="flex gap-2">
              <ActivityButton
                variant="solid"
                size="lg"
                className="flex-1"
                onClick={() => setPlaying((current) => !current)}
              >
                {playing ? <Pause className="fill-current" /> : <Play className="fill-current" />}
                {playing ? "Pause" : "Play"}
              </ActivityButton>
              <ActivityButton
                variant="soft"
                size="icon-lg"
                aria-label={saved ? "Saved" : "Save"}
                onClick={() => setSaved((current) => !current)}
              >
                {saved ? <Check /> : <Plus />}
              </ActivityButton>
              {onReset && (
                <ActivityButton variant="soft" size="icon-lg" aria-label="Reload feature" onClick={onReset}>
                  <RotateCcw />
                </ActivityButton>
              )}
            </ActivityReveal>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between pl-1">
              <ActivityShared name="title" text className="text-[15px] font-medium tracking-[-0.01em] text-white">
                {title}
              </ActivityShared>
              <ActivityCollapse />
            </div>
            <div className="flex justify-center py-6">
              <Rings large />
            </div>
            {error && (
              <ActivityReveal>
                <p className="text-center text-xs text-red-300">{error}</p>
              </ActivityReveal>
            )}
          </>
        )}
      </ActivityExpanded>
    </>
  )
}

export function showSong() {
  return activity.show({
    id: "song",
    view: SongActivity,
  })
}
