/**
 * `structuredClone` existe en Node 22 y en el WebView de Android, pero no está en `lib: ES2022`.
 * Se declara aquí para no traer los tipos de DOM ni de Node a un paquete que no los usa.
 */
declare function structuredClone<T>(value: T): T;
