import { describe, expect, it } from 'vitest';
import { schemaVersion } from './migrate';
import { MIGRATIONS } from './migrations';
import { SqlJsDriver } from './sql-js-driver';
import { splitSqlStatements } from './split-statements';

describe('splitSqlStatements', () => {
  it('parte en los ; y deja cada sentencia en una línea, sin el ; final', () => {
    expect(
      splitSqlStatements('CREATE TABLE a (x INTEGER);\n\n  INSERT INTO a\n  VALUES (1);'),
    ).toEqual(['CREATE TABLE a (x INTEGER)', 'INSERT INTO a VALUES (1)']);
  });

  it('acepta la última sentencia sin ; y descarta las vacías', () => {
    expect(splitSqlStatements(';; SELECT 1 ;\n;\nSELECT 2')).toEqual(['SELECT 1', 'SELECT 2']);
    expect(splitSqlStatements('  \n -- solo un comentario\n')).toEqual([]);
  });

  it('quita los comentarios de línea y de bloque', () => {
    expect(
      splitSqlStatements('SELECT 1 -- uno; no corta\n, 2 /* dos;\n tampoco */ AS b; SELECT 3'),
    ).toEqual(['SELECT 1 , 2 AS b', 'SELECT 3']);
  });

  it('respeta los textos y los identificadores, con sus escapes', () => {
    const script = `INSERT INTO t VALUES ('a;b -- c', 'it''s', "col;umn", \`x;y\`, [p;q]); SELECT 'z'`;
    expect(splitSqlStatements(script)).toEqual([
      `INSERT INTO t VALUES ('a;b -- c', 'it''s', "col;umn", \`x;y\`, [p;q])`,
      `SELECT 'z'`,
    ]);
  });

  it('no corta dentro del cuerpo de un trigger, aunque tenga CASE … END', () => {
    const script = `
      CREATE TRIGGER t_no_delete BEFORE DELETE ON t
      BEGIN
        SELECT RAISE(ABORT, 'Nada se borra');
        SELECT CASE WHEN old.x > 0 THEN 1 ELSE 0 END;
      END;
      create temp trigger t2 after insert on t begin select 1; end;
      SELECT 'después'`;
    expect(splitSqlStatements(script)).toEqual([
      "CREATE TRIGGER t_no_delete BEFORE DELETE ON t BEGIN SELECT RAISE(ABORT, 'Nada se borra'); SELECT CASE WHEN old.x > 0 THEN 1 ELSE 0 END; END",
      'create temp trigger t2 after insert on t begin select 1; end',
      "SELECT 'después'",
    ]);
  });

  it('una palabra BEGIN fuera de un trigger no abre un cuerpo', () => {
    expect(splitSqlStatements('BEGIN IMMEDIATE; COMMIT')).toEqual(['BEGIN IMMEDIATE', 'COMMIT']);
  });

  it('rechaza un guion mal cerrado', () => {
    expect(() => splitSqlStatements("SELECT 'abierto")).toThrow(SyntaxError);
    expect(() => splitSqlStatements('SELECT [abierto')).toThrow(SyntaxError);
    expect(() => splitSqlStatements('SELECT 1 /* abierto')).toThrow(SyntaxError);
    expect(() => splitSqlStatements('CREATE TRIGGER x AFTER INSERT ON t BEGIN SELECT 1;')).toThrow(
      SyntaxError,
    );
  });

  it('cada sentencia de las migraciones sale en una línea y sin "--"', () => {
    for (const migration of MIGRATIONS) {
      for (const statement of splitSqlStatements(migration.sql)) {
        expect(statement).not.toContain('\n');
        expect(statement).not.toContain('--');
      }
    }
  });

  it('correr las migraciones sentencia por sentencia deja el mismo esquema que de una vez', async () => {
    const schema = async (driver: SqlJsDriver) =>
      driver.query('SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY type, name');

    const whole = await SqlJsDriver.open();
    const split = await SqlJsDriver.open();
    // La tabla de versiones la crea migrate(); las migraciones la referencian.
    await schemaVersion(whole);
    await schemaVersion(split);
    for (const migration of MIGRATIONS) {
      await whole.execute(migration.sql);
      for (const statement of splitSqlStatements(migration.sql)) await split.execute(statement);
    }

    const expected = await schema(whole);
    const actual = await schema(split);
    // El texto guardado en sqlite_master cambia (sin comentarios ni saltos); los objetos no.
    expect(actual.map(({ type, name, tbl_name }) => ({ type, name, tbl_name }))).toEqual(
      expected.map(({ type, name, tbl_name }) => ({ type, name, tbl_name })),
    );
    expect(actual.filter((row) => row['type'] === 'trigger').length).toBeGreaterThan(10);
  });
});
