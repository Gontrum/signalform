export const nextMenuItemIndex = (
  key: string,
  currentIndex: number,
  itemCount: number,
): number | undefined => {
  if (itemCount <= 0) {
    return undefined
  }

  const lastIndex = itemCount - 1
  const isOnItem = currentIndex >= 0 && currentIndex <= lastIndex

  if (key === 'ArrowDown') {
    return isOnItem ? (currentIndex + 1) % itemCount : 0
  }

  if (key === 'ArrowUp') {
    return isOnItem ? (currentIndex - 1 + itemCount) % itemCount : lastIndex
  }

  if (key === 'Home') {
    return 0
  }

  if (key === 'End') {
    return lastIndex
  }

  return undefined
}
