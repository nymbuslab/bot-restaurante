require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const app = require("./ajuda/app");
const tenant = require("./ajuda/tenant");

after(async () => {
  await app.derrubar();
  await tenant.limparTudo();
});

test("o restaurante oculta cada contato da API pública e conserva os dados no painel", async () => {
  const emp = await tenant.criarEmpresa("visibilidade-cardapio");
  const telefone = "11900000000";
  const endereco = "Rua de Teste, 123";
  await tenant.prepararLoja(emp, { config: { restaurante: { telefone, endereco } } });
  const consulta = "/api/c/" + emp.slug;
  const publico = await app.pedir(consulta);
  assert.equal(publico.status, 200);
  assert.equal(publico.corpo.restaurante.telefone, telefone);
  assert.equal(publico.corpo.restaurante.endereco, endereco);

  const autenticado = { token: emp.token };
  const config = (await app.pedir("/api/config", autenticado)).corpo;
  config.restaurante.ocultarTelefonePublico = true;
  config.restaurante.ocultarEnderecoPublico = "sim";
  const salvar = () => app.pedir("/api/config", { ...autenticado, metodo: "PUT", corpo: config });
  assert.equal((await salvar()).status, 400);

  config.restaurante.ocultarEnderecoPublico = false;
  assert.equal((await salvar()).status, 200);
  let contatos = (await app.pedir(consulta)).corpo.restaurante;
  assert.equal(Object.hasOwn(contatos, "telefone"), false);
  assert.equal(contatos.endereco, endereco);

  config.restaurante.ocultarTelefonePublico = false;
  config.restaurante.ocultarEnderecoPublico = true;
  assert.equal((await salvar()).status, 200);
  contatos = (await app.pedir(consulta)).corpo.restaurante;
  assert.equal(contatos.telefone, telefone);
  assert.equal(Object.hasOwn(contatos, "endereco"), false);
  const interno = (await app.pedir("/api/config", autenticado)).corpo.restaurante;
  assert.equal(interno.telefone, telefone);
  assert.equal(interno.endereco, endereco);
});
