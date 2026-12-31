import { AlertDialog } from '@base-ui/react/alert-dialog'
import { Menu } from '@base-ui/react/menu'
import { Tabs } from '@base-ui/react/tabs'
import { Tooltip } from '@base-ui/react/tooltip'
import { HugeiconsIcon } from '@hugeicons/react'

/** HugeIcons wrapper matching Kettu's exact optical weight (strokeWidth 1.65). */
export function Icon({ icon, size = 15, strokeWidth = 1.65, className = '' }) {
  return <HugeiconsIcon icon={icon} size={size} strokeWidth={strokeWidth} color="currentColor" className={className} aria-hidden />
}

/** Stacked containers. */
export function DockerMark({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M3 4h18v7H3zM3 14h18v7H3zM7 7.5h1M7 17.5h1" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}

/** Delayed Base UI tooltip with macOS styling. */
export function Tip({ label, side = 'bottom', children }) {
  if (!label) return children
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner side={side} sideOffset={6} className="ui-tip-pos">
          <Tooltip.Popup className="ui-tip">{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

/** Base UI Tabs styled as a native macOS recessed segmented control with sliding thumb. */
export function Segmented({ value, onChange, options, ariaLabel }) {
  return (
    <Tabs.Root value={value} onValueChange={onChange} className="ui-seg-root">
      <Tabs.List className="ui-seg-list" aria-label={ariaLabel}>
        {options.map((opt) => (
          <Tabs.Tab key={opt.value} value={opt.value} className="ui-seg-tab">
            <span>{opt.label}</span>
            {opt.count !== undefined && <span className="ui-seg-count num">{opt.count}</span>}
          </Tabs.Tab>
        ))}
        <Tabs.Indicator className="ui-seg-thumb" />
      </Tabs.List>
    </Tabs.Root>
  )
}

/** Base UI popover menu for clean desktop overflow actions. */
export function ActionMenu({ trigger, items, align = 'end' }) {
  return (
    <Menu.Root>
      <Menu.Trigger render={trigger} />
      <Menu.Portal>
        <Menu.Positioner align={align} sideOffset={5} className="ui-menu-pos">
          <Menu.Popup className="ui-menu">
            {items.map((item, i) =>
              item.separator ? (
                <Menu.Separator key={`sep-${i}`} className="ui-menu-sep" />
              ) : (
                <Menu.Item
                  key={item.id}
                  disabled={item.disabled}
                  className={`ui-menu-item${item.danger ? ' danger' : ''}`}
                  onClick={item.onSelect}
                >
                  {item.icon && <Icon icon={item.icon} size={14} />}
                  <span>{item.label}</span>
                </Menu.Item>
              ),
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

/** Base UI AlertDialog for destructive actions (stop, remove, prune). */
export function ConfirmDialog({ dialog, cancelLabel, onClose }) {
  return (
    <AlertDialog.Root open={Boolean(dialog)} onOpenChange={(open) => { if (!open) onClose() }}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="ui-dialog-backdrop" />
        <AlertDialog.Popup className="ui-dialog">
          <AlertDialog.Title className="ui-dialog-title">{dialog?.title}</AlertDialog.Title>
          <AlertDialog.Description className="ui-dialog-desc">{dialog?.body}</AlertDialog.Description>
          <div className="ui-dialog-actions">
            <AlertDialog.Close className="ui-btn">{cancelLabel}</AlertDialog.Close>
            <button
              type="button"
              className="ui-btn danger"
              onClick={() => {
                const fn = dialog?.onOk
                onClose()
                if (fn) fn()
              }}
            >
              {dialog?.okLabel}
            </button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}

/** Crisp SVG telemetry sparkline. */
export function Sparkline({ values, colorVar }) {
  if (!values || values.length < 2) return null
  const max = Math.max(1, ...values)
  const step = 120 / (values.length - 1)
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(23 - (v / max) * 19).toFixed(1)}`).join(' ')
  return (
    <svg viewBox="0 0 120 26" preserveAspectRatio="none" className="spark" aria-hidden="true">
      <polygon points={`0,26 ${pts} 120,26`} fill={`color-mix(in srgb, var(${colorVar}) 12%, transparent)`} />
      <polyline points={pts} fill="none" stroke={`var(${colorVar})`} strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
