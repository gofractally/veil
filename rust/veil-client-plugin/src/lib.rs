//! Stateless, prompt-free local inspection. There is no action or query
//! to a node. The host only receives the caller's encoded image.
use psibase_client_plugin::{self as pcp, envelope, host, Error, Remote, Result};

mod interface {
    psibase_client_plugin::interface! {
        pub trait Api = "veil" {
            /// Initialize this local plugin.
            fn login(user: String, service: String, chain: String);
            /// Check one still image on the device. True only if both models passed.
            fn check(image: Vec<u8>) -> bool;
            /// Read the public local image policy version.
            fn policy() -> u32;
        }
    }
}

struct Veil;
const LIMIT: usize = 16 * 1024 * 1024;

impl interface::ApiHandler for Veil {
    async fn login(&self, _user: String, _service: String, _chain: String) -> Result<()> {
        if host::sender() != envelope::HOST {
            return Err(Error::new("Only the host may initialize Veil."));
        }
        Ok(())
    }
    async fn policy(&self) -> Result<u32> {
        Ok(1)
    }
    async fn check(&self, image: Vec<u8>) -> Result<bool> {
        if image.is_empty() || image.len() > LIMIT {
            return Err(Error::new("Choose a still image up to 16 MiB."));
        }
        let answer = Remote::new(envelope::HOST)
            .timeout(120_000)
            .call_raw("veil_scan", image)
            .await?;
        match answer.as_slice() {
            [1] => Ok(true),
            [0] => Ok(false),
            _ => Err(Error::new("No valid local image verdict.")),
        }
    }
}

async fn dispatch(m: pcp::Incoming) -> Result<Vec<u8>> {
    use interface::ApiHandler;
    // A plugin passes just the encoded bytes. The view uses the documented
    // PSSZ arguments. No caller may select a model, path, URL or threshold.
    if m.method == "check" && !envelope::is_view(&host::sender()) {
        return Ok(vec![u8::from(Veil.check(m.body).await?)]);
    }
    interface::api_dispatch(&Veil, &m.method, &m.body).await
}

pcp::export! {
    contract: 4,
    interfaces: [interface::api::Tag],
    tables: [],
    dispatch: |m: pcp::Incoming| async move { dispatch(m).await },
}
