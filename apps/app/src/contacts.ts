import { createContext, useContext } from 'react';

/** Lo que trae un contacto del celular para llenar el formulario del jugador. */
export interface PickedContact {
  readonly name: string;
  readonly phone: string | null;
}

/** Abre los contactos del celular. `null` si el banquero no escogió ninguno. */
export interface ContactPicker {
  pick(): Promise<PickedContact | null>;
}

/**
 * Limpia lo que trae la libreta: nombre sin espacios de más y celular sin espacios, guiones ni
 * paréntesis (se deja el `+` del indicativo). Sin nombre no hay contacto.
 */
export function cleanContact(
  name: string | null | undefined,
  phone: string | null | undefined,
): PickedContact | null {
  const cleanName = (name ?? '').replace(/\s+/g, ' ').trim();
  if (cleanName.length === 0) return null;
  const cleanPhone = (phone ?? '').replace(/[^\d+]/g, '');
  return { name: cleanName, phone: cleanPhone.length === 0 ? null : cleanPhone };
}

const ContactsContext = createContext<ContactPicker | null>(null);

export const ContactsProvider = ContactsContext.Provider;

/** Los contactos del celular. En la web no hay: `null`, y el botón no se muestra. */
export function useContacts(): ContactPicker | null {
  return useContext(ContactsContext);
}
