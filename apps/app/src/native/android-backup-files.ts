import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import type { BackupFiles } from '../backups';

const FOLDER = 'CuentasPoker';

/**
 * Los respaldos van a la carpeta pública Documentos/CuentasPoker: sobreviven si se desinstala la app o
 * se borran sus datos, y se pueden copiar al computador o mandar por WhatsApp (DT-014).
 * En Android 8 y 9 hace falta el permiso de almacenamiento; desde Android 10 no.
 */
export const androidBackupFiles: BackupFiles = {
  automatic: true,
  async save(fileName, text) {
    const permission = await Filesystem.checkPermissions();
    if (permission.publicStorage !== 'granted') {
      const asked = await Filesystem.requestPermissions();
      if (asked.publicStorage !== 'granted') {
        throw new Error(
          'La app no tiene permiso de guardar en Documentos. Dáselo en los ajustes del celular.',
        );
      }
    }
    await Filesystem.writeFile({
      path: `${FOLDER}/${fileName}`,
      data: text,
      directory: Directory.Documents,
      encoding: Encoding.UTF8,
      recursive: true,
    });
    return `Documentos/${FOLDER}/${fileName}`;
  },
};
