export function alertEnabled(person, key) {
  return person.notifications?.[key] !== false;
}

export function toggleAlert(person, key) {
  person.notifications = { ...person.notifications, [key]: !alertEnabled(person, key) };
}
