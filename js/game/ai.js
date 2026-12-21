// =============================================================
// ai.js — Pilotos rivais. Cada um usa o piloto automático do carro
// (linha ideal + perfil de velocidade) com personalidade própria:
//   ritmo    — quanto do limite da curva ele usa
//   agressao — fecha a porta / ultrapassa por dentro
//   linha    — faixa preferida (m, + = direita)
//   erro     — chance de errar (sair largo, frear cedo)
// Dificuldade escala tudo. Um "elástico" leve mantém a corrida
// disputada sem ficar injusto (nunca passa do limite físico do carro).
// =============================================================
import { DRIVERS } from '../sprites/carArt.js';

export const DIFFICULTY = {
  //            ritmo  motor  elástico  erros
  facil:   { skill: 0.72, accel: 0.8,  rubber: 0.12, err: 1.6 },
  normal:  { skill: 0.85, accel: 0.95, rubber: 0.09, err: 1.0 },
  dificil: { skill: 0.97, accel: 1.05, rubber: 0.04, err: 0.5 },
};

export const RIVAL_IDS = ['raposa', 'buldogue', 'galinha', 'porco'];

// Prepara um carro rival para a corrida (chamado no reset)
export function setupRival(car, diffName) {
  const D = DIFFICULTY[diffName] || DIFFICULTY.normal;
  const P = DRIVERS[car.id] || {};
  car.persona = P;
  car.diff = D;
  car.accel = 10 * D.accel;
  car.maxSpeed = 50;
  car.ai = { wobble: 0, wobbleT: 0, nextErr: 6 + Math.random() * 10, slowT: 0, stuckT: 0 };
  car.driver = rivalDriver;
}

function rivalDriver(car, race) {
  const P = car.persona, D = car.diff, ai = car.ai;
  const dt = 1 / 60;
  const p = race.player;

  // ---- Elástico: compara a distância de corrida com o jogador ----
  const gap = car.s - p.s;                 // + = rival à frente
  let rubber = 0;
  if (gap < -40) rubber = Math.min(1, (-gap - 40) / 120) * D.rubber;          // atrás: aperta
  else if (gap > 60) rubber = -Math.min(1, (gap - 60) / 160) * D.rubber;      // muito à frente: alivia
  // a última volta é "pra valer": menos elástico
  if (car.lap >= race.totalLaps) rubber *= 0.5;

  // ---- Erros de vez em quando (sai largo ou alivia) ----
  ai.nextErr -= dt;
  if (ai.nextErr <= 0) {
    ai.nextErr = 8 + Math.random() * 14;
    if (Math.random() < (P.erro || 0.2) * D.err) {
      if (Math.random() < 0.6) { ai.wobble = (Math.random() < 0.5 ? -1 : 1) * (1.5 + Math.random() * 2.5); ai.wobbleT = 1.2; }
      else ai.slowT = 1.0;
    }
  }
  if (ai.wobbleT > 0) ai.wobbleT -= dt; else ai.wobble *= 0.95;
  if (ai.slowT > 0) ai.slowT -= dt;

  const skill = Math.min(1.02, D.skill * (P.ritmo || 1) + rubber) * (ai.slowT > 0 ? 0.85 : 1);
  const inp = car.autopilot({
    skill,
    turbo: true,
    shift: (P.linha || 0) * 2 + ai.wobble,
    cars: race.cars,
    aggr: P.agressao,
  });

  // ---- Preso (parede, de lado, contramão): volta para a pista ----
  if (car.speed < 2 || car.wrongWay) ai.stuckT += dt; else ai.stuckT = 0;
  if (ai.stuckT > 2.2 && race.state === 'race') { ai.stuckT = 0; car.recover(); }
  return inp;
}
