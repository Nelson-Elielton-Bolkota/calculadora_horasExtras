/**
 * calculos.js — Lógica de cálculo de jornada segundo a CLT
 *
 * Toda a aritmética é feita em MINUTOS (números inteiros ou fracionários),
 * sem bibliotecas de data. Este arquivo funciona tanto no navegador
 * (window.Calculos) quanto no Node.js (module.exports), para que a mesma
 * lógica possa ser reutilizada e testada.
 *
 * Etapas do cálculo de um dia:
 *   1. Converter os horários "HH:MM" em minutos desde 00:00.
 *   2. Montar os trechos trabalhados (antes e depois do intervalo),
 *      somando 24h sempre que um horário final for menor que o inicial
 *      (virada de meia-noite — regra 4 do enunciado).
 *   3. Horas relógio = soma da duração dos trechos (o intervalo não conta).
 *   4. Horas noturnas relógio = minutos dos trechos dentro de 22h00–05h00
 *      (CLT Art. 73), incluindo a prorrogação da Súmula 60 do TST.
 *   5. Noturnas convertidas = noturnas relógio × (60 / 52,5), porque cada
 *      52min30s de relógio no período noturno vale 1 hora trabalhada.
 *   6. Jornada computada = horas diurnas + noturnas convertidas,
 *      onde horas diurnas = horas relógio − noturnas relógio.
 *   7. Horas extras = MAX(jornada computada − 8h, 0) — nunca negativo.
 */
(function (global) {
  'use strict';

  var MINUTOS_DIA = 24 * 60;           // 1440
  var JORNADA_NORMAL = 8 * 60;         // 480 min = 8h (jornada diária padrão)
  var NOTURNO_INICIO = 22 * 60;        // 22:00 → 1320 min
  var NOTURNO_FIM = 29 * 60;           // 05:00 do dia seguinte → 1740 min
  var FATOR_NOTURNO = 60 / 52.5;       // hora noturna reduzida (Art. 73 §1º)

  /* ------------------------------------------------------------------ *
   * Conversão e formatação
   * ------------------------------------------------------------------ */

  /** "HH:MM" → minutos desde 00:00, ou null se vazio/inválido. */
  function parseHora(str) {
    if (typeof str !== 'string') return null;
    var m = str.trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    var h = parseInt(m[1], 10);
    var min = parseInt(m[2], 10);
    if (h > 23 || min > 59) return null;
    return h * 60 + min;
  }

  /** minutos → "HH:MM" (arredonda para o minuto mais próximo). */
  function formataHM(minutos) {
    var total = Math.round(minutos);
    var h = Math.floor(total / 60);
    var m = total % 60;
    return (h < 10 ? '0' + h : String(h)) + ':' + (m < 10 ? '0' + m : String(m));
  }

  /** minutos → horas decimais com vírgula (ex.: 1233 min → "20,55"). */
  function formataDecimal(minutos) {
    return (Math.round(minutos) / 60).toFixed(2).replace('.', ',');
  }

  /* ------------------------------------------------------------------ *
   * Período noturno (22h00–05h00)
   * ------------------------------------------------------------------ */

  /** Interseção (em minutos) entre dois intervalos [aIni,aFim] e [bIni,bFim]. */
  function sobreposicao(aIni, aFim, bIni, bFim) {
    return Math.max(0, Math.min(aFim, bFim) - Math.max(aIni, bIni));
  }

  /**
   * Janelas noturnas na linha do tempo absoluta usada pelos trechos.
   * A janela base é [1320, 1740] (22:00 → 05:00 do dia seguinte) e se
   * repete a cada 24h. k = -1..2 cobre jornadas que começam na madrugada
   * (00:00–05:00 do próprio dia) e jornadas longas que viram a noite.
   */
  function janelasNoturnas() {
    var janelas = [];
    for (var k = -1; k <= 2; k++) {
      janelas.push([NOTURNO_INICIO + k * MINUTOS_DIA, NOTURNO_FIM + k * MINUTOS_DIA]);
    }
    return janelas;
  }

  /**
   * Minutos noturnos (relógio) de uma lista de trechos trabalhados.
   *
   * Regra básica: soma da interseção de cada trecho com as janelas 22h–5h.
   *
   * Prorrogação (Súmula 60, item II, do TST): se a jornada cobriu o período
   * noturno INTEIRO (começou até as 22h e seguiu até depois das 05h), o
   * trabalho que continua após as 05h também conta como noturno. A
   * prorrogação é limitada ao fim da jornada e ao início da próxima janela
   * noturna, para nunca contar o mesmo minuto duas vezes.
   */
  function minutosNoturnos(trechos) {
    if (!trechos.length) return 0;

    var janelas = janelasNoturnas();
    var total = 0;
    var i, j;

    // 1) Interseção normal com as janelas 22h–5h
    for (i = 0; i < trechos.length; i++) {
      for (j = 0; j < janelas.length; j++) {
        total += sobreposicao(trechos[i][0], trechos[i][1], janelas[j][0], janelas[j][1]);
      }
    }

    // 2) Prorrogação da jornada noturna (Súmula 60 TST)
    var inicioJornada = trechos[0][0];
    var fimJornada = trechos[trechos.length - 1][1];

    for (j = 0; j < janelas.length; j++) {
      var jIni = janelas[j][0];
      var jFim = janelas[j][1];
      var coberturaTotal = inicioJornada <= jIni && fimJornada >= jFim;
      if (coberturaTotal && fimJornada > jFim) {
        // só minutos efetivamente trabalhados após as 05h (exclui intervalo),
        // e nunca além do início da janela noturna seguinte
        var limite = Math.min(fimJornada, jIni + MINUTOS_DIA);
        for (i = 0; i < trechos.length; i++) {
          total += sobreposicao(trechos[i][0], trechos[i][1], jFim, limite);
        }
      }
    }

    return total;
  }

  /* ------------------------------------------------------------------ *
   * Cálculo de um dia
   * ------------------------------------------------------------------ */

  /**
   * Calcula um dia de trabalho.
   *
   * @param {Object} dia — { entrada, inicio_intervalo, fim_intervalo, saida } em "HH:MM"
   * @returns {Object} {
   *   trabalhado: boolean,       // há jornada válida calculada
   *   aviso: string|null,        // mensagem de erro/atenção para a linha
   *   minutos: {                 // valores brutos em minutos (fracionários)
   *     relogio, noturnas, noturnasConvertidas, jornadaComputada, extras
   *   },
   *   calculado: {               // valores formatados "HH:MM" (para exibir/salvar)
   *     horas_relogio, noturnas_relogio, noturnas_convertidas,
   *     jornada_computada, horas_extras
   *   }
   * }
   */
  function calculaDia(dia) {
    var vazio = {
      trabalhado: false,
      aviso: null,
      minutos: { relogio: 0, noturnas: 0, noturnasConvertidas: 0, jornadaComputada: 0, extras: 0 },
      calculado: null
    };

    var entrada = parseHora(dia.entrada);
    var iniInt = parseHora(dia.inicio_intervalo);
    var fimInt = parseHora(dia.fim_intervalo);
    var saida = parseHora(dia.saida);

    var algumPreenchido = entrada !== null || iniInt !== null || fimInt !== null || saida !== null;
    if (!algumPreenchido) return vazio; // linha em branco: dia não trabalhado

    if (entrada === null || saida === null) {
      vazio.aviso = 'Preencha entrada e saída.';
      return vazio;
    }
    if ((iniInt === null) !== (fimInt === null)) {
      vazio.aviso = 'Intervalo incompleto: preencha início e fim (ou deixe os dois vazios).';
      return vazio;
    }

    /* Linha do tempo absoluta em minutos, começando na entrada.
     * Cada horário seguinte que for numericamente menor que o anterior
     * ganha +24h (virada de meia-noite) — aplicado separadamente a cada
     * trecho, conforme a regra 4. */
    var trechos = [];
    var fimJornada;

    if (iniInt !== null) {
      var t1 = iniInt;
      while (t1 < entrada) t1 += MINUTOS_DIA;      // trecho pré-intervalo vira a noite
      var t2 = fimInt;
      while (t2 < t1) t2 += MINUTOS_DIA;           // o próprio intervalo vira a noite
      var t3 = saida;
      while (t3 < t2) t3 += MINUTOS_DIA;           // trecho pós-intervalo vira a noite
      trechos.push([entrada, t1]);                 // entrada → início do intervalo
      trechos.push([t2, t3]);                      // fim do intervalo → saída
      fimJornada = t3;
    } else {
      var fim = saida;
      while (fim < entrada) fim += MINUTOS_DIA;    // jornada direta que vira a noite
      trechos.push([entrada, fim]);
      fimJornada = fim;
    }

    var aviso = null;
    if (fimJornada - entrada > MINUTOS_DIA) {
      // A sequência de horários só fecha somando mais de 24h — quase sempre
      // é digitação trocada (ex.: saída antes da entrada sem virada real).
      aviso = 'Horários inconsistentes: a jornada passa de 24h. Confira entrada, intervalo e saída.';
    }

    // 3) Horas relógio: soma dos trechos (o intervalo não conta como jornada)
    var relogio = 0;
    for (var i = 0; i < trechos.length; i++) {
      relogio += trechos[i][1] - trechos[i][0];
    }

    // 4) Horas noturnas relógio (22h–5h + prorrogação Súmula 60)
    var noturnas = minutosNoturnos(trechos);

    // 5) Conversão da hora noturna reduzida: × (60 / 52,5)
    var noturnasConvertidas = noturnas * FATOR_NOTURNO;

    // 6) Jornada computada = diurnas + noturnas convertidas
    var diurnas = relogio - noturnas;
    var jornadaComputada = diurnas + noturnasConvertidas;

    // 7) Horas extras: o que passar de 8h, nunca negativo
    var extras = Math.max(jornadaComputada - JORNADA_NORMAL, 0);

    return {
      trabalhado: relogio > 0,
      aviso: aviso,
      minutos: {
        relogio: relogio,
        noturnas: noturnas,
        noturnasConvertidas: noturnasConvertidas,
        jornadaComputada: jornadaComputada,
        extras: extras
      },
      calculado: {
        horas_relogio: formataHM(relogio),
        noturnas_relogio: formataHM(noturnas),
        noturnas_convertidas: formataHM(noturnasConvertidas),
        jornada_computada: formataHM(jornadaComputada),
        horas_extras: formataHM(extras)
      }
    };
  }

  /* ------------------------------------------------------------------ *
   * Totais do mês
   * ------------------------------------------------------------------ */

  /**
   * Soma os resultados de vários dias.
   * @param {Array} resultados — saídas de calculaDia()
   * @returns {Object} totais em minutos brutos + formatados + contadores
   */
  function calculaTotais(resultados) {
    var soma = { relogio: 0, noturnas: 0, noturnasConvertidas: 0, jornadaComputada: 0, extras: 0 };
    var diasTrabalhados = 0;
    var diasComExtra = 0;
    var diasComNoturno = 0;

    for (var i = 0; i < resultados.length; i++) {
      var r = resultados[i];
      if (!r || !r.trabalhado) continue;
      soma.relogio += r.minutos.relogio;
      soma.noturnas += r.minutos.noturnas;
      soma.noturnasConvertidas += r.minutos.noturnasConvertidas;
      soma.jornadaComputada += r.minutos.jornadaComputada;
      soma.extras += r.minutos.extras;
      diasTrabalhados++;
      if (Math.round(r.minutos.extras) > 0) diasComExtra++;
      if (Math.round(r.minutos.noturnas) > 0) diasComNoturno++;
    }

    return {
      minutos: soma,
      formatado: {
        horas_relogio: formataHM(soma.relogio),
        noturnas_relogio: formataHM(soma.noturnas),
        noturnas_convertidas: formataHM(soma.noturnasConvertidas),
        jornada_computada: formataHM(soma.jornadaComputada),
        horas_extras: formataHM(soma.extras)
      },
      decimal: {
        horas_relogio: formataDecimal(soma.relogio),
        noturnas_relogio: formataDecimal(soma.noturnas),
        noturnas_convertidas: formataDecimal(soma.noturnasConvertidas),
        jornada_computada: formataDecimal(soma.jornadaComputada),
        horas_extras: formataDecimal(soma.extras)
      },
      dias_trabalhados: diasTrabalhados,
      dias_com_extra: diasComExtra,
      dias_com_noturno: diasComNoturno
    };
  }

  var Calculos = {
    parseHora: parseHora,
    formataHM: formataHM,
    formataDecimal: formataDecimal,
    calculaDia: calculaDia,
    calculaTotais: calculaTotais,
    JORNADA_NORMAL: JORNADA_NORMAL,
    FATOR_NOTURNO: FATOR_NOTURNO
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Calculos; // Node.js (testes / reuso no servidor)
  } else {
    global.Calculos = Calculos; // navegador
  }
})(typeof window !== 'undefined' ? window : this);
