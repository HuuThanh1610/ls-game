// ⚠️ Dán URL Web App Google Apps Script CỦA BẠN vào đây sau khi deploy (xem README mục "Google Sheets leaderboard").
const URL = "https://script.google.com/macros/s/AKfycbxkKq2DskxlpXLZMkgSlecV8nsRosZ0hVkWtZqN8HNdZIiJ8IdNftFK_NsVsoJ3WFfv/exec";
const toQueryString = (params) => new URLSearchParams(
  Object.entries(params).reduce((acc, [key, value]) => {
    if (value !== undefined && value !== null) acc[key] = String(value)
    return acc
  }, {})
).toString()

export async function submitScore(record) {
  const query = toQueryString({
    action: "submit",
    name: record.displayName,
    wrongCount: record.wrongCount,
    seconds: record.seconds,
    completedAt: record.completedAt,
  })
  await fetch(`${URL}?${query}`, { method: "GET", mode: "no-cors" })
}

export async function fetchLeaderboard() {
  try {
    const res = await fetch(`${URL}?action=fetch&t=${Date.now()}`);
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}
