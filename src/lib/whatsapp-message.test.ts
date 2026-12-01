import { describe, expect, it } from 'vitest';
import { admin } from '@/content/ar';
import { whatsapp } from '@/content/ar/whatsapp';
import { fillWhatsappMessage, hasUnfillableToken } from '@/lib/whatsapp-message';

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

describe('a target without an order (a lead, a customer with no known order)', () => {
  const lead = { name: undefined, orderNo: undefined, totalIqd: undefined };

  it('an undefined order number drops the token and the one space before it', () => {
    expect(fillWhatsappMessage(`هلا، بخصوص طلبك ${T.orderNo} شكراً`, { ...base, orderNo: undefined })).toBe('هلا، بخصوص طلبك شكراً');
    expect(fillWhatsappMessage(`${T.orderNo}`, { ...base, orderNo: undefined })).toBe('');
    expect(fillWhatsappMessage(`رقم${T.orderNo}`, { ...base, orderNo: '' })).toBe('رقم');
  });

  it('an undefined total drops the token and the one space before it, a null one still says «يُحدد عند التأكيد»', () => {
    expect(fillWhatsappMessage(`المجموع ${T.total}`, { ...base, totalIqd: undefined })).toBe('المجموع');
    expect(fillWhatsappMessage(`المجموع ${T.total}`, { ...base, totalIqd: null })).toBe(`المجموع ${admin.orders.totalUnset}`);
  });

  it('a lead reads well with all three tokens missing', () => {
    const out = fillWhatsappMessage(`هلا ${T.name}، طلبك ${T.orderNo} مجموعه ${T.total}`, lead);
    expect(out).toBe('هلا، طلبك مجموعه');
    expect(out).not.toMatch(/null|undefined|NaN|\{/);
  });

  it('an order number that holds a token or `$&` stays literal', () => {
    expect(fillWhatsappMessage(`${T.orderNo}`, { ...base, orderNo: `${T.total}$&` })).toBe(`${T.total}$&`);
  });
});

describe('hasUnfillableToken', () => {
  it('true only when the text holds a token this target cannot fill', () => {
    expect(hasUnfillableToken(`طلبك ${T.orderNo}`, { orderNo: undefined, totalIqd: 1 })).toBe(true);
    expect(hasUnfillableToken(`مجموعه ${T.total}`, { orderNo: 'EP-1', totalIqd: undefined })).toBe(true);
    expect(hasUnfillableToken(`طلبك ${T.orderNo}`, { orderNo: 'EP-1', totalIqd: undefined })).toBe(false);
    expect(hasUnfillableToken(`مجموعه ${T.total}`, { orderNo: undefined, totalIqd: null })).toBe(false);
    expect(hasUnfillableToken(`هلا ${T.name}`, { orderNo: undefined, totalIqd: undefined })).toBe(false);
    expect(hasUnfillableToken('بدون رموز', { orderNo: undefined, totalIqd: undefined })).toBe(false);
  });
});

