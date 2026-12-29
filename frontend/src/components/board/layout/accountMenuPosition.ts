export interface AccountMenuAnchor {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface AccountMenuViewport {
  width: number;
  height: number;
}

export interface AccountMenuSize {
  width: number;
  height: number;
}

/** Keep the account popover in the viewport as the rail switches orientation. */
export function getAccountMenuPosition(
  anchor: AccountMenuAnchor,
  viewport: AccountMenuViewport,
  menu: AccountMenuSize,
) {
  const width = Math.max(1, Math.min(menu.width, viewport.width - 16));
  const height = Math.max(1, Math.min(menu.height, viewport.height - 16));
  const desktopRail = viewport.width >= 1024;
  const requestedTop = desktopRail ? anchor.top : anchor.bottom + 8;
  const requestedLeft = desktopRail ? anchor.right + 12 : anchor.left;
  return {
    top: Math.max(8, Math.min(requestedTop, viewport.height - height - 8)),
    left: Math.max(8, Math.min(requestedLeft, viewport.width - width - 8)),
  };
}
