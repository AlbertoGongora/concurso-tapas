// Datos fijos del concurso. El número delante del id de cada plato es su acto:
// las reglas de Firestore lo usan para saber si el acto está abierto.

export const ACTS = [
  { n: 1, roman: 'I', name: 'La carta', words: 'Deseo · Ilusión · Comienzo', color: '#2F6B3A', start: '21:10' },
  { n: 2, roman: 'II', name: 'El taller de los elfos', words: 'Oficio · Detalle · Ingenio', color: '#1E4F8F', start: '21:40' },
  { n: 3, roman: 'III', name: 'El trineo despega', words: 'Viaje · Ritmo · Sorpresa', color: '#B3262E', start: '22:10' },
  { n: 4, roman: 'IV', name: 'Bajo el árbol', words: 'Regalo · Emoción · Recuerdo', color: '#9A7020', start: '22:50' },
  { n: 5, roman: 'Epílogo', name: 'Galletas para Papá Noel', words: 'El mejor postre', color: '#B8456E', start: '23:20' },
];

export const DISHES = [
  { id: '1-vikingos', act: 1, kind: 'tapa', name: 'Vikingos', cook: 'Ramon' },
  { id: '1-mandarina', act: 1, kind: 'tapa', name: 'Mandarina del KGB', cook: 'Margo' },
  { id: '2-perla', act: 2, kind: 'tapa', name: 'Perla de mar sobre crema y crujiente ibérico', cook: 'Merche' },
  { id: '2-marterra', act: 2, kind: 'tapa', name: 'Mar y terra', cook: 'Kike' },
  { id: '3-trompetas', act: 3, kind: 'tapa', name: 'Trompetas cremosas', cook: 'Alberto' },
  { id: '3-castellana', act: 3, kind: 'tapa', name: 'Castellana', cook: 'Sabina' },
  { id: '4-secreto', act: 4, kind: 'tapa', name: 'El secreto de Papá Noel', cook: 'Joel' },
  { id: '4-capricho', act: 4, kind: 'tapa', name: 'Capricho de Navidad', cook: 'Sabi' },
  { id: '5-sueno', act: 5, kind: 'postre', name: 'Tu sueño de Navidad', cook: 'Julia' },
  { id: '5-yayo', act: 5, kind: 'postre', name: 'El favorito del Yayo', cook: 'Marcus' },
  { id: '5-duende', act: 5, kind: 'postre', name: 'Delicias de duende', cook: 'Astrid' },
];

// kid: true = vota Alberto por él desde el panel (no sale en el desplegable)
export const PEOPLE = [
  { id: 'ramon', name: 'Ramon', dish: '1-vikingos', time: '21:00', note: 'La traes lista: emplatas a las' },
  { id: 'margo', name: 'Margo', dish: '1-mandarina', time: '21:00', note: 'La traes lista: emplatas a las' },
  { id: 'merche', name: 'Merche', dish: '2-perla', time: '21:30', note: 'Entras en cocina a las' },
  { id: 'kike', name: 'Kike', dish: '2-marterra', time: '21:35', note: 'Entras en cocina a las' },
  { id: 'alberto', name: 'Alberto', dish: '3-trompetas', time: '22:00', note: 'Entras en cocina a las' },
  { id: 'sabina', name: 'Sabina', dish: '3-castellana', time: '22:00', note: 'Entras en cocina a las' },
  { id: 'sabi', name: 'Sabi', dish: '4-capricho', time: '22:30', note: 'Entras en cocina a las' },
  { id: 'joel', name: 'Joel', dish: '4-secreto', time: '22:40', note: 'Entras en cocina a las' },
  { id: 'julia', name: 'Julia', dish: '5-sueno', time: '23:10', note: 'Emplatas tu postre a las' },
  { id: 'marcus', name: 'Marcus', dish: '5-yayo', time: '23:10', note: 'Emplatas tu postre a las', kid: true },
  { id: 'astrid', name: 'Astrid', dish: '5-duende', time: '23:10', note: 'Emplatas tu postre a las', kid: true },
];

// Hora prevista de la entrega de premios (sin contar retrasos).
export const AWARDS_TIME = '23:55';

export const CRITERIA = {
  tapa: ['Presentación', 'Textura', 'Sabor', 'Originalidad'],
  postre: ['¿Qué pinta tiene?', '¿Qué rico está?', '¿Repetirías?'],
};

export const dish = (id) => DISHES.find((d) => d.id === id);
export const person = (id) => PEOPLE.find((p) => p.id === id);
export const act = (n) => ACTS.find((a) => a.n === n);
export const dishesOfAct = (n) => DISHES.filter((d) => d.act === n);
export const cooksOfAct = (n) => PEOPLE.filter((p) => dish(p.dish).act === n);
