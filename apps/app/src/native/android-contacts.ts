import { registerPlugin } from '@capacitor/core';
import { cleanContact, type ContactPicker } from '../contacts';

/** El plugin propio de la app (`android/.../ContactPickerPlugin.java`). */
interface ContactPickerPlugin {
  pick(): Promise<{ cancelled: boolean; name?: string; phone?: string }>;
}

const plugin = registerPlugin<ContactPickerPlugin>('ContactPicker');

export const androidContacts: ContactPicker = {
  async pick() {
    const result = await plugin.pick();
    if (result.cancelled) return null;
    const contact = cleanContact(result.name, result.phone);
    if (contact === null) throw new Error('Ese contacto no tiene nombre.');
    return contact;
  },
};
