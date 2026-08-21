export default function BrandMark({ compact = false }) {
  return <div className={`brand ${compact ? "brand--compact" : ""}`} aria-label="Tư tưởng Hồ Chí Minh về con người"><img className="brand-logo" src="/assets/coffee-game/history-mark.svg" alt="" aria-hidden="true" /><span lang="vi"><strong>Tư Tưởng Hồ Chí Minh</strong><small>Về Con Người</small></span></div>
}
