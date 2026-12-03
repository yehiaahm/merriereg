import Link from 'next/link';
import { formatEgpAr } from '@/lib/money';
import { SHIPPING_ZONES, ZONE_LABELS_AR } from '@/lib/shipping';
import { DELIVERY_TEXT_AR, EXCHANGE_DAYS, arDays, whatsappLink } from '@/lib/store-policy';

// Exchange & returns policy, linked from the product page, checkout and the
// order confirmation. Numbers come from lib/store-policy.ts and lib/shipping.ts
// so this page always says exactly what checkout charges and promises.
// ⚠️ Review the wording with the business before launch — it's a promise.

export const metadata = {
  title: 'سياسة الاستبدال والاسترجاع — Exchange & Returns',
  description: `استبدال خلال ${EXCHANGE_DAYS} يوم، الدفع عند الاستلام، والتوصيل لكل المحافظات.`,
};

export default function PolicyPage() {
  const wa = whatsappLink('مساء الخير، عايز أستبدل/أرجّع أوردر رقم: ');
  const days = `${EXCHANGE_DAYS} ${arDays(EXCHANGE_DAYS)}`;

  return (
    <main className="container policy" dir="rtl" lang="ar">
      <h1>سياسة الاستبدال والاسترجاع</h1>
      <p className="policy-lede">
        عايزينك تطلب وانت مطمّن: الدفع عند الاستلام، و{' '}
        <strong>استبدال خلال {days} من يوم ما الأوردر يوصلك</strong>.
      </p>

      <section>
        <h2>الاستبدال (مقاس أو لون تاني)</h2>
        <ul>
          <li>تقدر تطلب الاستبدال خلال {days} من استلام الأوردر.</li>
          <li>القطعة لازم تكون بحالتها الأصلية: مش ملبوسة ولا متغسلة، والتيكت لسه عليها.</li>
          <li>لو المقاس أو اللون اللي عايزه مش متاح، تقدر تختار قطعة تانية بنفس القيمة أو تسترجع فلوسك.</li>
        </ul>
      </section>

      <section>
        <h2>الاسترجاع</h2>
        <ul>
          <li>تقدر ترجّع القطعة خلال نفس المدة ({days}) وبنفس الشروط.</li>
          <li>لو الأوردر وصلك فيه عيب صناعة أو وصلك منتج غلط، بنستبدله أو نرجعلك فلوسك، ومصاريف الشحن علينا.</li>
          <li>في غير كده، مصاريف الشحن بتاعة الاسترجاع على العميل، وبنقولك عليها قبل ما المندوب يجيلك.</li>
          <li>الفلوس بترجعلك بنفس طريقة الدفع (كاش أو محفظة/تحويل) بعد ما القطعة توصلنا ونتأكد من حالتها.</li>
        </ul>
      </section>

      <section>
        <h2>إزاي تطلب استبدال أو استرجاع؟</h2>
        <p>
          ابعتلنا رقم الأوردر (هتلاقيه في صفحة تأكيد الطلب) والقطعة اللي عايز تغيّرها
          {wa ? (
            <>
              {' '}
              على{' '}
              <a href={wa} target="_blank" rel="noopener">
                واتساب
              </a>
            </>
          ) : (
            ' على إنستجرام'
          )}
          ، وهنرتب مع المندوب يجي ياخدها.
        </p>
      </section>

      <section>
        <h2>الشحن والتوصيل</h2>
        <p>{DELIVERY_TEXT_AR}، والدفع عند الاستلام.</p>
        <table className="policy-table">
          <thead>
            <tr>
              <th scope="col">المنطقة</th>
              <th scope="col">مصاريف الشحن</th>
            </tr>
          </thead>
          <tbody>
            {SHIPPING_ZONES.map((z) => (
              <tr key={z.id}>
                <td>{ZONE_LABELS_AR[z.id]}</td>
                <td>{formatEgpAr(z.rate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <p className="policy-back">
        <Link href="/products">← كمّل تسوّق</Link>
      </p>
    </main>
  );
}
