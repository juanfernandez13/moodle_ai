import assert from "node:assert/strict";
import test from "node:test";
import { courseLink } from "../../src/client/features/dates/helpers.ts";

test("o link abre a página da disciplina no Moodle em que se entrou, com ou sem pasta e barra no fim", () => {
  assert.equal(courseLink("https://moodle.exemplo.edu.br", 803), "https://moodle.exemplo.edu.br/course/view.php?id=803");
  assert.equal(courseLink("https://exemplo.edu.br/moodle/", 7), "https://exemplo.edu.br/moodle/course/view.php?id=7");
  assert.equal(courseLink("http://localhost:3211", 20), "http://localhost:3211/course/view.php?id=20");
});

test("sem endereço, com endereço estranho ou número inválido não há link", () => {
  assert.equal(courseLink(undefined, 803), null);
  assert.equal(courseLink("javascript:alert(1)", 803), null);
  assert.equal(courseLink("não é endereço", 803), null);
  assert.equal(courseLink("https://moodle.exemplo.edu.br", 0), null);
  assert.equal(courseLink("https://moodle.exemplo.edu.br", 1.5), null);
});
