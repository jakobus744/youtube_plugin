// fertige designs, auf youtube, mobil und music gleich
// values faerbt die seite, radius ist die rundung der vorschaubilder

const D = (id, label, radius, bg, raised, menu, text, textSecondary, accent, outline, progress = accent) => ({
  id,
  label,
  radius,
  design: true,
  values: { bg, raised, menu, text, textSecondary, accent, outline, playerBar: raised, progress }
})

export const designs = [
  D('schwarz', 'Schwarz', 8, '#000000', '#141414', '#1c1c1c', '#f2f2f2', '#9c9c9c', '#f2f2f2', '#2a2a2a', '#ff3b30'),
  D('graphit', 'Graphit', 12, '#17191d', '#23262c', '#2b2f36', '#eceef2', '#9aa1ad', '#8ab4f8', '#363b44'),
  D('flieder', 'Flieder', 16, '#1a1625', '#2b2340', '#332a4b', '#f4ecfb', '#ab9fc0', '#ff8fd8', '#41365c'),
  D('mitternacht', 'Mitternacht', 12, '#0c1326', '#18223d', '#1f2b4b', '#e8eeff', '#8f9dc2', '#ffc857', '#2b3a61'),
  D('tanne', 'Tanne', 12, '#0f1915', '#1b2a23', '#22352c', '#e7f1ea', '#92a89b', '#7fd6a2', '#2f473b'),
  D('kakao', 'Kakao', 16, '#1c1512', '#2b211c', '#362a23', '#f5e9df', '#b7a193', '#f0965a', '#47372e')
]

// farben eines designs ohne die, die eine seite nicht kennt
export const designsFor = (colorIds) => designs.map((d) => ({ ...d, values: Object.fromEntries(Object.entries(d.values).filter(([k]) => colorIds.includes(k))) }))
