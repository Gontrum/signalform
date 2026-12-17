const ANCHOR_GAP_PX = 4
const VIEWPORT_MARGIN_PX = 8

export type MenuAnchor = {
  readonly top: number
  readonly right: number
  readonly bottom: number
  readonly left: number
}

export type MenuViewport = {
  readonly width: number
  readonly height: number
}

type VerticalOffset =
  | { readonly top: number; readonly bottom?: never }
  | { readonly bottom: number; readonly top?: never }

export type MenuPosition = VerticalOffset & { readonly left: number }

const verticalOffset = (anchor: MenuAnchor, viewportHeight: number): VerticalOffset => {
  const anchorCentre = (anchor.top + anchor.bottom) / 2
  return anchorCentre <= viewportHeight / 2
    ? { top: anchor.bottom + ANCHOR_GAP_PX }
    : { bottom: viewportHeight - anchor.top + ANCHOR_GAP_PX }
}

const leftOffset = (anchor: MenuAnchor, viewportWidth: number, menuWidth: number): number => {
  const rightAligned = anchor.right - menuWidth
  const preferred = rightAligned < VIEWPORT_MARGIN_PX ? anchor.left : rightAligned
  const largestFitting = viewportWidth - VIEWPORT_MARGIN_PX - menuWidth
  return Math.max(VIEWPORT_MARGIN_PX, Math.min(preferred, largestFitting))
}

export const menuPosition = (
  anchor: MenuAnchor,
  viewport: MenuViewport,
  menuWidth: number,
): MenuPosition => ({
  ...verticalOffset(anchor, viewport.height),
  left: leftOffset(anchor, viewport.width, menuWidth),
})
