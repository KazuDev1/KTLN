export type SigningPolicy = {
  signingDurationHours: number;
  signingReminderHours: number[];
};

export type SigningForm = {
  duration: string;
  firstReminder: string;
  lastReminder: string;
};

export function signingForm(value: SigningPolicy): SigningForm {
  return {
    duration: String(value.signingDurationHours),
    firstReminder: String(value.signingReminderHours[0] ?? ""),
    lastReminder: String(value.signingReminderHours[1] ?? ""),
  };
}

export function parseSigningPolicy(form: SigningForm) {
  const duration = Number(form.duration);
  if (!Number.isInteger(duration) || duration < 1 || duration > 8760) {
    return "invalidDuration";
  }
  const reminders = [form.firstReminder, form.lastReminder]
    .filter((input) => input.trim() !== "")
    .map(Number);
  if (
    reminders.some((hours) => !Number.isInteger(hours) || hours < 1 || hours >= duration) ||
    new Set(reminders).size !== reminders.length
  ) {
    return "invalidReminder";
  }
  return {
    signingDurationHours: duration,
    signingReminderHours: reminders.sort((a, b) => b - a),
  };
}
