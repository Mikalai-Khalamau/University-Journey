class Slider {
  constructor(options = {}) {
    const settings = Object.assign(
      {
        container: "#slider",
        images: [],
        loop: true,
        navs: true,
        pags: true,
        auto: true,
        stopMouseHover: true,
        delay: 5
      },
      options
    );

    this.container =
      typeof settings.container === "string"
        ? document.querySelector(settings.container)
        : settings.container;

    if (!this.container) {
      throw new Error("Slider: контейнер не найден");
    }

    this.images = Array.isArray(settings.images) ? settings.images.slice() : [];
    this.loop = Boolean(settings.loop);
    this.navs = Boolean(settings.navs);
    this.pags = Boolean(settings.pags);
    this.auto = Boolean(settings.auto);
    this.stopMouseHover = Boolean(settings.stopMouseHover);
    this.delay = this.normalizeDelay(settings.delay);

    this.current = 0;
    this.timer = null;
    this.hovered = false;

    this._render();
    this._bind();
    this._update();
    this._startAuto();
  }

  normalizeDelay(value) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) return 5;
    return Math.min(60, Math.max(1, parsed));
  }

  setDelay(seconds) {
    this.delay = this.normalizeDelay(seconds);
    this._startAuto();
    return this.delay;
  }

  next() {
    this.goTo(this.current + 1);
  }

  prev() {
    this.goTo(this.current - 1);
  }

  goTo(index) {
    const total = this.images.length;
    if (!total) return;

    let target = index;
    if (this.loop) {
      target = ((index % total) + total) % total;
    } else {
      target = Math.min(total - 1, Math.max(0, index));
    }

    this.current = target;
    this._update();
    if (this.auto) this._startAuto();
  }

  _render() {
    this.container.classList.add("slider", "is-ready");
    this.container.innerHTML = "";

    const viewport = document.createElement("div");
    viewport.className = "slider__viewport";

    this.slides = this.images.map((item, index) => {
      const data = typeof item === "string" ? { src: item } : item || {};
      const link = document.createElement(data.href ? "a" : "div");
      link.className = "slider__slide";
      link.setAttribute("data-index", String(index));
      if (data.href) {
        link.href = data.href;
        link.setAttribute("aria-label", data.caption || "Слайд " + (index + 1));
      }

      const img = document.createElement("img");
      img.className = "slider__image";
      img.src = data.src || "";
      img.alt = data.alt || data.caption || "Слайд " + (index + 1);
      img.loading = index === 0 ? "eager" : "lazy";
      link.appendChild(img);

      if (data.caption) {
        const caption = document.createElement("span");
        caption.className = "slider__caption slider__caption--bottom";
        caption.textContent = data.caption;
        link.appendChild(caption);
      }

      viewport.appendChild(link);
      return link;
    });

    this.container.appendChild(viewport);
    this.viewport = viewport;

    if (this.navs) {
      this.prevButton = document.createElement("button");
      this.prevButton.type = "button";
      this.prevButton.className = "slider__nav slider__nav--prev";
      this.prevButton.setAttribute("aria-label", "Предыдущий слайд");
      this.prevButton.innerHTML = "&#10094;";

      this.nextButton = document.createElement("button");
      this.nextButton.type = "button";
      this.nextButton.className = "slider__nav slider__nav--next";
      this.nextButton.setAttribute("aria-label", "Следующий слайд");
      this.nextButton.innerHTML = "&#10095;";

      this.container.appendChild(this.prevButton);
      this.container.appendChild(this.nextButton);
    }

    if (this.pags) {
      this.dotsBox = document.createElement("div");
      this.dotsBox.className = "slider__dots";
      this.dotsBox.setAttribute("role", "tablist");
      this.dotsBox.setAttribute("aria-label", "Пагинация слайдера");

      this.dots = this.images.map((_, index) => {
        const dot = document.createElement("button");
        dot.type = "button";
        dot.className = "slider__dot";
        dot.setAttribute("role", "tab");
        dot.setAttribute("aria-label", "Слайд " + (index + 1));
        dot.setAttribute("data-index", String(index));
        this.dotsBox.appendChild(dot);
        return dot;
      });

      this.container.appendChild(this.dotsBox);
    }

    this.counter = document.createElement("div");
    this.counter.className = "slider__counter";
    this.counter.setAttribute("aria-live", "polite");
    this.container.appendChild(this.counter);
  }

  _bind() {
    if (this.nextButton) {
      this.nextButton.addEventListener("click", () => this.next());
    }
    if (this.prevButton) {
      this.prevButton.addEventListener("click", () => this.prev());
    }
    if (this.dotsBox) {
      this.dotsBox.addEventListener("click", (event) => {
        const dot = event.target.closest(".slider__dot");
        if (!dot) return;
        this.goTo(Number(dot.dataset.index));
      });
    }

    if (this.auto && this.stopMouseHover) {
      this.container.addEventListener("mouseenter", () => {
        this.hovered = true;
        this._stopAuto();
      });
      this.container.addEventListener("mouseleave", () => {
        this.hovered = false;
        this._startAuto();
      });
    }

  }

  _update() {
    const total = this.images.length;
    if (!total) {
      this.counter.textContent = "0/0";
      return;
    }

    this.slides.forEach((slide, index) => {
      const active = index === this.current;
      slide.classList.toggle("is-active", active);
      slide.setAttribute("aria-hidden", String(!active));
      if (slide.tagName === "A") {
        slide.tabIndex = active ? 0 : -1;
      }
    });

    if (this.dots) {
      this.dots.forEach((dot, index) => {
        const active = index === this.current;
        dot.classList.toggle("is-active", active);
        dot.setAttribute("aria-selected", String(active));
      });
    }

    if (!this.loop) {
      if (this.prevButton) this.prevButton.disabled = this.current === 0;
      if (this.nextButton) {
        this.nextButton.disabled = this.current === total - 1;
      }
    }

    this.counter.textContent = this.current + 1 + "/" + total;
  }

  _startAuto() {
    this._stopAuto();
    if (!this.auto || this.hovered || this.images.length < 2) return;
    this.timer = window.setInterval(() => {
      if (this.loop) {
        this.next();
      } else if (this.current < this.images.length - 1) {
        this.next();
      } else {
        this._stopAuto();
      }
    }, this.delay * 1000);
  }

  _stopAuto() {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }
}

window.Slider = Slider;
