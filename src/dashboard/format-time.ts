export function formatTime(seconds: number, baselineHour: number, withSeconds = false) {
  const total = baselineHour * 3_600 + seconds;
  const day = Math.floor(total / 86_400);
  const hours = String(Math.floor(total / 3_600) % 24).padStart(2, '0');
  const minutes = String(Math.floor(total / 60) % 60).padStart(2, '0');
  const remainder = String(total % 60).padStart(2, '0');
  return `${hours}:${minutes}${withSeconds ? `:${remainder}` : ''}${day ? ` J+${day}` : ''}`;
}
