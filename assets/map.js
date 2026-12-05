(() => {
  const proofs = [...document.querySelectorAll("[data-proof]")];
  if (!proofs.length) return;
  const links = [...document.querySelectorAll("[data-claim]")];
  const status = document.getElementById("selection");
  const ids = new Set(proofs.map(({ id }) => id));

  function show(id) {
    if (!ids.has(id)) return;
    for (const proof of proofs) proof.hidden = proof.id !== id;
    for (const link of links) {
      if (link.dataset.claim === id) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    }
    status.textContent = id;
  }

  for (const link of links) {
    link.addEventListener("click", () => show(link.dataset.claim));
  }
  window.addEventListener("hashchange", () => show(window.location.hash.slice(1)));
  const requested = window.location.hash.slice(1);
  show(ids.has(requested) ? requested : proofs[0].id);
})();
