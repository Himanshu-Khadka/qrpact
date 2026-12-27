import { policies } from "../policies";
import { SimpleHeader, Footer, topics } from "../footer";
import site from "../../site.json";
export const dynamicParams = false;
export function generateStaticParams() {
  return Object.keys(policies).map((topic) => ({ topic }));
}
type Props = { params: Promise<{ topic: string }> };
export async function generateMetadata({ params }: Props) {
  const item = policies[(await params).topic];
  return { title: item.title + " · QRpact", description: item.summary };
}
export default async function Legal({ params }: Props) {
  const { topic } = await params;
  const item = policies[topic];
  return (
    <>
      <SimpleHeader />
      <main className="policy">
        <div className="policyHead">
          <small>QRpact &nbsp; / &nbsp; Policies</small>
          <h1>{item.title}</h1>
          <p>{item.summary}</p>
          <small>
            Updated{" "}
            {new Date(site.policyDate).toLocaleDateString("en-US", {
              timeZone: "UTC",
              month: "long",
              day: "numeric",
              year: "numeric",
            })}
          </small>
        </div>
        <div className="columns">
          <aside>
            <b>Policies</b>
            {topics.slice(0, 5).map(([key, label]) => (
              <a
                key={key}
                aria-current={topic === key ? "page" : undefined}
                href={"/" + key + "/"}
              >
                {label}
              </a>
            ))}
            <a href="/support/">Get support</a>
          </aside>
          <article>
            {item.sections.map(([title, body]) => (
              <section key={title}>
                <h2>{title}</h2>
                <p>{body}</p>
              </section>
            ))}
            <section className="contactCard">
              <h2>Contact QRpact</h2>
              <p>
                {[
                  site.name || "Independent operator of QRpact",
                  site.address,
                  site.jurisdiction,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {site.supportEmail && (
                <a href={"mailto:" + site.supportEmail}>{site.supportEmail}</a>
              )}
              <a className="btn dark" href="/support/">
                Contact support
              </a>
            </section>
          </article>
        </div>
      </main>
      <Footer />
    </>
  );
}
