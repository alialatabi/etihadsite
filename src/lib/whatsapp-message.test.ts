import { describe, expect, it } from 'vitest';
import { admin } from '@/content/ar';
import { whatsapp } from '@/content/ar/whatsapp';
import { fillWhatsappMessage } from '@/lib/whatsapp-message';

const T = whatsapp.tokens;
const base = { name: 'أحمد', orderNo: 'EP-251107-AB3C', totalIqd: 12_500 };

describe('fillWhatsappMessage', () => {
  it('replaces all three tokens', () => {
    const text = `هلا ${T.name}، طلبك ${T.orderNo} مجموعه ${T.total}`;
    expect(fillWhatsappMessage(text, base)).toBe('هلا أحمد، طلبك EP-251107-AB3C مجموعه 12,500 د.ع');
  });

  it('replaces a token every time it appears', () => {
    const text = `${T.orderNo} / ${T.orderNo} / ${T.name} ${T.name}`;
    expect(fillWhatsappMessage(text, base)).toBe('EP-251107-AB3C / EP-251107-AB3C / أحمد أحمد');
  });

  it('a missing name drops the placeholder and the space before it', () => {
    const text = `هلا ${T.name}، طلبك جاهز`;
    expect(fillWhatsappMessage(text, { ...base, name: undefined })).toBe('هلا، طلبك جاهز');
    expect(fillWhatsappMessage(text, { ...base, name: '' })).toBe('هلا، طلبك جاهز');
    expect(fillWhatsappMessage(text, { ...base, name: '   ' })).toBe('هلا، طلبك جاهز');
  });

  it('a missing name at the very start leaves no stray space', () => {
    expect(fillWhatsappMessage(`${T.name} طلبك جاهز`, { ...base, name: undefined })).toBe(' طلبك جاهز');
    expect(fillWhatsappMessage(`${T.name}`, { ...base, name: undefined })).toBe('');
  });

  it('only the space right before the name placeholder goes, other spaces stay', () => {
    expect(fillWhatsappMessage(`يا  ${T.name} هلا`, { ...base, name: undefined })).toBe('يا  هلا');
  });

  it('the name is trimmed', () => {
    expect(fillWhatsappMessage(`هلا ${T.name}`, { ...base, name: '  علي  ' })).toBe('هلا علي');
  });

  it('an unknown total reads «يُحدد عند التأكيد», never null or undefined', () => {
    const out = fillWhatsappMessage(`المجموع: ${T.total}`, { ...base, totalIqd: null });
    expect(out).toBe(`المجموع: ${admin.orders.totalUnset}`);
    expect(out).not.toMatch(/null|undefined|NaN/);
  });

  it('a total that is not a finite number is treated as unknown', () => {
    expect(fillWhatsappMessage(T.total, { ...base, totalIqd: Number.NaN })).toBe(admin.orders.totalUnset);
  });

  it('a total of 0 is a real total', () => {
    expect(fillWhatsappMessage(T.total, { ...base, totalIqd: 0 })).toBe('0 د.ع');
  });

  it('a name that holds a token stays literal (single pass)', () => {
    const name = `${T.orderNo}`;
    expect(fillWhatsappMessage(`هلا ${T.name} ${T.orderNo}`, { ...base, name })).toBe(`هلا ${T.orderNo} EP-251107-AB3C`);
    expect(fillWhatsappMessage(`${T.name}`, { ...base, name: `${T.name}${T.total}` })).toBe(`${T.name}${T.total}`);
  });

  it('a name with replacement patterns ($&, $1, $$, $`) stays literal', () => {
    for (const name of ['$&', '$1', '$$', '$`', "$'", '$<x>']) {
      expect(fillWhatsappMessage(`هلا ${T.name}!`, { ...base, name })).toBe(`هلا ${name}!`);
    }
  });

  it('an order number with replacement patterns stays literal too', () => {
    expect(fillWhatsappMessage(T.orderNo, { ...base, orderNo: 'A$&B' })).toBe('A$&B');
  });

  it('unknown {words} are kept as typed', () => {
    expect(fillWhatsappMessage('هلا {شي} و {name} و {}', base)).toBe('هلا {شي} و {name} و {}');
  });

  it('newlines are kept', () => {
    const text = `هلا ${T.name}\n\nطلبك ${T.orderNo}\nشكراً`;
    expect(fillWhatsappMessage(text, base)).toBe('هلا أحمد\n\nطلبك EP-251107-AB3C\nشكراً');
  });

  it('text without tokens comes back unchanged', () => {
    expect(fillWhatsappMessage('طلبك جاهز', base)).toBe('طلبك جاهز');
    expect(fillWhatsappMessage('', base)).toBe('');
  });
});
