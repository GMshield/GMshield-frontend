import { describe, expect, it } from 'vitest';

import { translator } from '@/messages';
import en from '@/messages/en.json';
import ptBR from '@/messages/pt-BR.json';
import { SETTING_NAMES, parseSetting, reasonText, settingField, settingText } from '@/setting-values';

const MB = 1024 * 1024;

describe('the settings in words and fields (Story 9.9)', () => {
  it('says each value with its unit, in the language', () => {
    const [pt, english] = [translator('pt-BR'), translator('en')];
    expect(settingText('storage', 2000 * MB, 'pt-BR', pt)).toBe('2.000 MB');
    expect(settingText('storage', 2000 * MB, 'en', english)).toBe('2,000 MB');
    expect(settingText('limit_window', 86_400, 'pt-BR', pt)).toBe('1.440 minutos');
    expect(settingText('limit_window', 60, 'pt-BR', pt)).toBe('1 minuto');
    expect(settingText('rate_window', 90, 'pt-BR', pt)).toBe('1,5 minutos');
    expect(settingText('spending_ceiling', 125_050, 'pt-BR', pt).replace(/\s/g, ' ')).toBe('US$ 1.250,50');
    expect(settingText('spending_ceiling', 125_050, 'en', english)).toBe('$1,250.50');
    expect(settingText('spending_ceiling', null, 'pt-BR', pt)).toBe('sem teto');
    expect(Object.keys(ptBR.administration.limits.names).sort()).toEqual([...SETTING_NAMES].sort());
    expect(Object.keys(en.administration.limits.names)).toEqual(Object.keys(ptBR.administration.limits.names));
  });

  it('a field reads back what it shows', () => {
    for (const language of ['pt-BR', 'en'] as const) {
      for (const [name, value] of [['file_size', 100 * MB], ['storage', MB * MB], ['limit_window', 86_400], ['pages', 0], ['questions', 1_000_000], ['spending_ceiling', 100_000_000], ['spending_ceiling', 1], ['spending_ceiling', null]] as const) {
        expect(parseSetting(name, settingField(name, value, language), language)).toEqual({ value });
      }
    }
  });

  it('reads digits, thousands in their places and cents, and refuses anything else', () => {
    expect(parseSetting('pages', ' 1.000 ', 'pt-BR')).toEqual({ value: 1000 });
    expect(parseSetting('pages', '1,000', 'en')).toEqual({ value: 1000 });
    expect(parseSetting('pages', '007', 'en')).toEqual({ value: 7 });
    expect(parseSetting('pages', '-5', 'en')).toEqual({ value: -5 });
    expect(parseSetting('rate_window', '5', 'en')).toEqual({ value: 300 });
    expect(parseSetting('spending_ceiling', '12,5', 'pt-BR')).toEqual({ value: 1250 });
    expect(parseSetting('spending_ceiling', '12.05', 'en')).toEqual({ value: 1205 });
    for (const typed of ['', '2.5', '2,5', '1,000', '10.00', 'dez', '1e3', '+5', '--5', '5 6', 'NaN']) {
      expect(parseSetting('pages', typed, 'pt-BR'), typed).toEqual({ reason: 'not_whole' });
    }
    expect(parseSetting('spending_ceiling', '1,234', 'pt-BR')).toEqual({ reason: 'not_whole' });
    // A first group led by 0 may mean a fraction.
    for (const [language, typed] of [['pt-BR', ['0.500', '00.500', '012.500', '0.500,00']], ['en', ['0,500', '00,500', '012,500', '0,500.00']]] as const) {
      for (const text of typed) {
        expect(parseSetting('spending_ceiling', text, language), text).toEqual({ reason: 'not_whole' });
      }
      expect(parseSetting('pages', typed[0], language)).toEqual({ reason: 'not_whole' });
    }
    expect(parseSetting('pages', '9'.repeat(40), 'en')).toEqual({ reason: 'too_large' });
    expect(parseSetting('pages', `-${'9'.repeat(40)}`, 'en')).toEqual({ reason: 'too_small' });
  });

  it('says every reason in words, with the bounds', () => {
    const t = translator('pt-BR');
    expect(reasonText('file_size', 'too_large', 'pt-BR', t)).toBe('O máximo é 2.048 MB.');
    expect(reasonText('limit_window', 'too_large', 'pt-BR', t)).toBe('O máximo é 43.200 minutos.');
    expect(reasonText('spending_ceiling', 'too_small', 'pt-BR', t).replace(/\s/g, ' ')).toBe('O mínimo é US$ 0,01.');
    expect(reasonText('questions', 'too_small', 'pt-BR', t)).toBe('O mínimo é 0 perguntas.');
    expect(reasonText('spending_ceiling', 'not_whole', 'pt-BR', t)).not.toBe(reasonText('pages', 'not_whole', 'pt-BR', t));
  });
});
