/** The ticket prefix suggested by a space's name: the first letters of its words, upper case, at most 5. */
export function keyFromName(name: string): string {
  return name.split(' ').map(w => w[0]?.toUpperCase() || '').join('').slice(0, 5);
}

/** What the create/edit space form saves: text trimmed and the key in capitals. */
export function spaceFormFields(name: string, key: string, icon: string, description: string) {
  return { name: name.trim(), key: key.toUpperCase().trim(), icon, description: description.trim() };
}
