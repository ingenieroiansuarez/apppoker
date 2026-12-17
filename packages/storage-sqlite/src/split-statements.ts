/**
 * Parte un guion SQL (por ejemplo, una migración) en sentencias completas, una por elemento.
 *
 * Existe porque el plugin nativo de SQLite parte los guiones con una heurística (corta en `;\n` y
 * borra todo lo que siga a `--` en cada línea, aun dentro de un texto), que rompe los triggers de
 * varias líneas. Aquí se parte bien y cada sentencia sale en una sola línea:
 *
 * - quita los comentarios (`-- …` y `/* … *\/`);
 * - respeta los textos `'…'` y los identificadores `"…"`, `` `…` `` y `[…]`;
 * - no corta en los `;` del cuerpo `BEGIN … END` de un `CREATE TRIGGER` (con `CASE … END` adentro);
 * - junta los espacios y saltos de línea que quedan fuera de los textos en un solo espacio.
 *
 * Las sentencias salen sin el `;` final. Es puro y no depende de SQLite.
 */
export function splitSqlStatements(script: string): string[] {
  const statements: string[] = [];
  let current = '';
  let pendingSpace = false;
  /** Palabras clave de la sentencia actual, en mayúsculas, para reconocer los triggers. */
  let words: string[] = [];
  let inTriggerBody = false;
  let caseDepth = 0;

  const emit = (text: string): void => {
    if (pendingSpace && current !== '') current += ' ';
    pendingSpace = false;
    current += text;
  };
  const finish = (): void => {
    if (current !== '') statements.push(current);
    current = '';
    pendingSpace = false;
    words = [];
    inTriggerBody = false;
    caseDepth = 0;
  };
  const isTrigger = (): boolean =>
    words[0] === 'CREATE' &&
    (words[1] === 'TRIGGER' ||
      ((words[1] === 'TEMP' || words[1] === 'TEMPORARY') && words[2] === 'TRIGGER'));

  let i = 0;
  while (i < script.length) {
    const char = script.charAt(i);
    const next = script.charAt(i + 1);

    if (char === '-' && next === '-') {
      const end = script.indexOf('\n', i);
      i = end === -1 ? script.length : end;
      pendingSpace = true;
      continue;
    }
    if (char === '/' && next === '*') {
      const end = script.indexOf('*/', i + 2);
      if (end === -1) throw new SyntaxError('Comentario /* sin cerrar en el guion SQL');
      i = end + 2;
      pendingSpace = true;
      continue;
    }
    if (char === "'" || char === '"' || char === '`' || char === '[') {
      const close = char === '[' ? ']' : char;
      let j = i + 1;
      for (;;) {
        if (j >= script.length) throw new SyntaxError(`Falta cerrar ${char} en el guion SQL`);
        if (script.charAt(j) === close) {
          // Dentro de comillas, la comilla doble ('' o "") es un escape, no el cierre.
          if (close !== ']' && script.charAt(j + 1) === close) {
            j += 2;
            continue;
          }
          break;
        }
        j += 1;
      }
      emit(script.slice(i, j + 1));
      i = j + 1;
      continue;
    }
    if (/\s/.test(char)) {
      pendingSpace = true;
      i += 1;
      continue;
    }
    if (char === ';') {
      if (inTriggerBody) {
        emit(';');
        i += 1;
        continue;
      }
      finish();
      i += 1;
      continue;
    }
    if (/[A-Za-z_]/.test(char)) {
      let j = i + 1;
      while (j < script.length && /[A-Za-z0-9_$]/.test(script.charAt(j))) j += 1;
      const word = script.slice(i, j);
      const upper = word.toUpperCase();
      words.push(upper);
      if (isTrigger()) {
        if (!inTriggerBody && upper === 'BEGIN') {
          inTriggerBody = true;
        } else if (inTriggerBody && upper === 'CASE') {
          caseDepth += 1;
        } else if (inTriggerBody && upper === 'END') {
          if (caseDepth > 0) caseDepth -= 1;
          else inTriggerBody = false;
        }
      }
      emit(word);
      i = j;
      continue;
    }
    // Cualquier otro carácter (números, operadores, paréntesis, comas) va tal cual.
    emit(char);
    i += 1;
  }
  if (inTriggerBody) throw new SyntaxError('Trigger sin END en el guion SQL');
  finish();
  return statements;
}
