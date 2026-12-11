document.addEventListener("DOMContentLoaded", () => {
  // Pastikan GSAP tersedia
  if (typeof gsap === "undefined") {
    console.error("GSAP belum dimuat!");
    return;
  }

  // =====================================
  // SIDEBAR ANIMATION
  // =====================================

  const sidebar = document.querySelector("#accordionSidebar");

  if (sidebar) {
    // Sidebar muncul dari kiri
    gsap.from(sidebar, {
      x: -40,
      opacity: 0,
      duration: 0.8,
      ease: "power3.out",
    });

    // Logo animation
    gsap.from(".sidebar-brand", {
      scale: 0.7,
      opacity: 0,
      duration: 0.7,
      delay: 0.2,
      ease: "back.out(1.7)",
    });

    // Menu muncul berurutan
    gsap.from("#accordionSidebar .nav-item", {
      x: -25,
      opacity: 0,
      duration: 0.6,
      stagger: 0.12,
      delay: 0.3,
      ease: "power2.out",
    });

    // Divider animation
    gsap.from("#accordionSidebar .sidebar-divider", {
      scaleX: 0,
      opacity: 0,
      duration: 0.5,
      stagger: 0.1,
      delay: 0.4,
      transformOrigin: "left",
      ease: "power2.out",
    });

    // Sidebar menu hover
    document.querySelectorAll("#accordionSidebar .nav-link").forEach((menu) => {
      menu.addEventListener("mouseenter", () => {
        gsap.to(menu, {
          x: 5,
          duration: 0.25,
          ease: "power2.out",
        });
      });

      menu.addEventListener("mouseleave", () => {
        gsap.to(menu, {
          x: 0,
          duration: 0.25,
          ease: "power2.out",
        });
      });
    });
  }

  // =====================================
  // TOPBAR ANIMATION
  // =====================================

  const topbar = document.querySelector(".topbar");

  if (topbar) {
    // Topbar muncul dari atas
    gsap.from(topbar, {
      y: -30,
      opacity: 0,
      duration: 0.8,
      ease: "power3.out",
    });

    // Item topbar muncul berurutan
    gsap.from(".topbar .navbar-nav > li", {
      y: -15,
      opacity: 0,
      duration: 0.5,
      stagger: 0.1,
      delay: 0.3,
      ease: "power2.out",
    });

    // Tombol topbar hover
    document.querySelectorAll(".topbar button").forEach((button) => {
      button.addEventListener("mouseenter", () => {
        gsap.to(button, {
          scale: 1.08,
          duration: 0.2,
          ease: "power2.out",
        });
      });

      button.addEventListener("mouseleave", () => {
        gsap.to(button, {
          scale: 1,
          duration: 0.2,
          ease: "power2.out",
        });
      });
    });
  }
});
