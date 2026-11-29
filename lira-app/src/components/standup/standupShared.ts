export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const todayStr = () => new Date().toISOString().slice(0, 10);

/** The next Monday to Friday after today, as YYYY-MM-DD in local time. */
export const nextWeekday = () => {
  const d = new Date();
  do { d.setDate(d.getDate() + 1); } while (d.getDay() === 0 || d.getDay() === 6);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
