//! Shared page chrome, tokens, and small primitives for the Context Constructor mockups.

use opencode_ui::palette::{Pal, kit};
use rune::{Color, Direction, El, Icon, TextStyle, col, el, icon, row, spacer, text};
use rune_kit::{Badge, BadgeVariant};
use rune_theme_opencode::icons as ic;

use super::data::{Accent, Effect};

pub const TITLE: TextStyle = TextStyle::new(18.0, 600.0).lh(24.0).tracking(-0.2);
pub const HEADING: TextStyle = TextStyle::new(14.0, 600.0).lh(20.0).tracking(-0.1);
pub const BODY: TextStyle = TextStyle::new(13.0, 440.0).lh(20.0).tracking(-0.04);
pub const BODY_MED: TextStyle = TextStyle::new(13.0, 530.0).lh(20.0).tracking(-0.04);
pub const SMALL: TextStyle = TextStyle::new(12.0, 440.0).lh(18.0).tracking(-0.02);
pub const SMALL_MED: TextStyle = TextStyle::new(12.0, 530.0).lh(18.0).tracking(-0.02);
pub const LABEL: TextStyle = TextStyle::new(11.0, 530.0).lh(16.0).tracking(0.04);
pub const CODE: TextStyle = TextStyle::new(12.0, 440.0).lh(18.0).mono();
pub const CODE_SMALL: TextStyle = TextStyle::new(11.0, 440.0).lh(16.0).mono();
pub const MONO_BADGE: TextStyle = TextStyle::new(11.0, 440.0).lh(14.0).mono();

pub static DRAG_HANDLE: Icon = Icon {
    name: "cc-drag-handle",
    view: 16.0,
    body: r#"<circle cx="5.5" cy="4" r="1.15" fill="currentColor"/><circle cx="10.5" cy="4" r="1.15" fill="currentColor"/><circle cx="5.5" cy="8" r="1.15" fill="currentColor"/><circle cx="10.5" cy="8" r="1.15" fill="currentColor"/><circle cx="5.5" cy="12" r="1.15" fill="currentColor"/><circle cx="10.5" cy="12" r="1.15" fill="currentColor"/>"#,
};

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Section {
    Profiles,
    Conditions,
    Chat,
}

pub fn rule(p: &Pal) -> El {
    rune::rule(0.5, p.border).w_full()
}

pub fn accent_color(p: &Pal, accent: Accent) -> Color {
    match accent {
        Accent::Blue => p.accent,
        Accent::Amber => p.warning,
        Accent::Violet => p.info,
        Accent::Teal => p.success,
        Accent::Gray => p.muted,
    }
}

/// The mock's page frame with the app navigation, screen header and section tabs.
pub fn page(p: &Pal, key: &str, active: Section, header: El, body: El) -> El {
    col()
        .key(key)
        .w(1040.0)
        .h(660.0)
        .radius(12.0)
        .fill(p.bg_base)
        .box_shadow(Pal::ring_out(p.ring))
        .shadow(2.0, 6.0, p.shadow)
        .clip_rounded(12.0)
        .child(topbar(p))
        .child(rule(p))
        .child(header)
        .child(section_tabs(p, active))
        .child(rule(p))
        .child(col().w_full().grow(1.0).shrink().min_h(0.0).child(body))
}

fn topbar(p: &Pal) -> El {
    let idle_tab = row().h(28.0).px(10.0).center_y().child(text("Automations").font(SMALL).color(p.muted));
    let active_tab = row()
        .h(28.0)
        .px(10.0)
        .gap(6.0)
        .center_y()
        .radius(6.0)
        .fill(p.layer2)
        .box_shadow(Pal::ring_in(p.border_muted))
        .child(icon(&ic::FILE_TREE, 13.0).color(p.icon_muted))
        .child(text("Context Constructor").font(SMALL_MED).color(p.text));
    row()
        .key("cc-topbar")
        .w_full()
        .h(42.0)
        .px(14.0)
        .gap(4.0)
        .center_y()
        .fill(p.bg_deep)
        .child(idle_tab)
        .child(active_tab)
        .child(spacer())
        .child(
            row()
                .h(22.0)
                .px(7.0)
                .center_y()
                .radius(4.0)
                .fill(p.layer1)
                .box_shadow(Pal::ring_in(p.border_muted))
                .child(text("Design mockup").font(LABEL).color(p.faint)),
        )
}

pub fn header(p: &Pal, title: &str, subtitle: &str, actions: El) -> El {
    row()
        .key("cc-header")
        .w_full()
        .px(20.0)
        .py(12.0)
        .gap(12.0)
        .items_center()
        .child(
            col()
                .grow(1.0)
                .shrink()
                .min_w(0.0)
                .gap(2.0)
                .child(text(title.to_owned()).font(TITLE).color(p.text))
                .child(text(subtitle.to_owned()).font(BODY).color(p.muted).wrap()),
        )
        .child(actions)
}

fn section_tabs(p: &Pal, active: Section) -> El {
    let tabs = [
        ("Profiles", Section::Profiles),
        ("Conditions", Section::Conditions),
        ("Chat context", Section::Chat),
    ];
    row().key("cc-section-tabs").w_full().px(20.0).pb(8.0).gap(4.0).children(tabs.into_iter().map(|(label, tab)| {
        let on = tab == active;
        let style = if on { SMALL_MED } else { SMALL };
        let mut item = row()
            .h(28.0)
            .px(10.0)
            .center_y()
            .radius(6.0)
            .child(text(label).font(style).color(if on { p.text } else { p.muted }));
        if on {
            item = item.fill(p.layer2).box_shadow(Pal::ring_in(p.border_muted));
        }
        item
    }))
}

pub fn card(p: &Pal) -> El {
    col().w_full().radius(10.0).fill(p.layer1).box_shadow(Pal::ring_in(p.border_muted))
}

/// A titled section card: icon + title + subtitle, an optional aside, and a hairline above the body.
pub fn section(p: &Pal, key: &str, glyph: &'static Icon, title: &str, subtitle: &str, aside: Option<El>, body: El) -> El {
    card(p)
        .key(key.to_owned())
        .child(
            row()
                .w_full()
                .px(14.0)
                .py(10.0)
                .gap(8.0)
                .center_y()
                .child(icon(glyph, 16.0).color(p.icon_muted))
                .child(
                    col()
                        .grow(1.0)
                        .shrink()
                        .min_w(0.0)
                        .gap(1.0)
                        .child(text(title.to_owned()).font(HEADING).color(p.text))
                        .child(text(subtitle.to_owned()).font(SMALL).color(p.muted).wrap()),
                )
                .children(aside),
        )
        .child(rule(p))
        .child(body)
}

pub fn effect_badge(p: &Pal, effect: Effect) -> El {
    let (label, variant) = match effect {
        Effect::Allow => ("allow", BadgeVariant::Success),
        Effect::Deny => ("deny", BadgeVariant::Danger),
        Effect::Ask => ("ask", BadgeVariant::Warning),
    };
    Badge::new(label).variant(variant).non_live().mono().build(&kit(p)).border_layout()
}

pub fn neutral_badge(p: &Pal, label: &str) -> El {
    Badge::new(label.to_owned()).non_live().mono().build(&kit(p)).border_layout()
}

pub fn accent_badge(p: &Pal, label: &str) -> El {
    Badge::new(label.to_owned()).variant(BadgeVariant::Accent).non_live().mono().build(&kit(p)).border_layout()
}

pub fn subtle_badge(p: &Pal, label: &str) -> El {
    Badge::new(label.to_owned()).variant(BadgeVariant::Subtle).non_live().mono().build(&kit(p)).border_layout()
}

pub fn type_badge(p: &Pal, kind: &str) -> El {
    let ink = match kind {
        "prompt" => p.muted,
        "alternatives" => p.accent,
        "instructions" => p.info,
        "tools" => p.success,
        "generated" => p.warning,
        _ => p.muted,
    };
    row()
        .h(18.0)
        .px(5.0)
        .center_y()
        .radius(4.0)
        .fill(p.bg_deep)
        .box_shadow(Pal::ring_in(p.border_muted))
        .child(text(kind.to_owned()).font(MONO_BADGE).color(ink))
}

pub fn mode_badge(p: &Pal, mode: &str) -> El {
    let fill = match mode {
        "substitute" => p.layer3,
        "append" => p.v2.success.bg,
        "after-first-line" => p.v2.info.bg,
        "replace" => p.v2.warning.bg,
        _ => p.layer2,
    };
    let ink = match mode {
        "replace" => p.v2.warning.fg,
        "append" => p.v2.success.fg,
        "after-first-line" => p.v2.info.fg,
        _ => p.muted,
    };
    row()
        .h(18.0)
        .px(5.0)
        .center_y()
        .radius(4.0)
        .fill(fill)
        .child(text(mode.to_owned()).font(MONO_BADGE).color(ink))
}

pub fn condition_chip(p: &Pal, condition: &str) -> El {
    row()
        .h(20.0)
        .px(6.0)
        .gap(4.0)
        .center_y()
        .radius(4.0)
        .fill(p.bg_deep)
        .box_shadow(Pal::ring_in(p.border))
        .child(text("if").font(LABEL).color(p.faint))
        .child(text(condition.to_owned()).font(CODE_SMALL).color(p.muted).truncate().dir(Direction::Auto))
}

pub fn status_badge(p: &Pal, active: bool) -> El {
    if active {
        Badge::new("included").variant(BadgeVariant::Success).non_live().mono().build(&kit(p)).border_layout()
    } else {
        Badge::new("inactive")
            .non_live()
            .mono()
            .colors(p.bg_deep, p.faint, Some(p.border))
            .build(&kit(p))
            .border_layout()
    }
}

pub fn result_badge(p: &Pal, met: bool, yes: &str, no: &str) -> El {
    let badge = Badge::new(if met { yes } else { no }).non_live().mono();
    let badge = if met { badge.variant(BadgeVariant::Success) } else { badge.variant(BadgeVariant::Danger) };
    badge.build(&kit(p)).border_layout()
}

pub fn status_dot(p: &Pal, active: bool) -> El {
    el().size(6.0, 6.0).radius(3.0).fill(if active { p.success } else { p.faint })
}

/// A small static switch, `on` or `off`, for the mockups' toggles.
pub fn toggle(p: &Pal, on: bool) -> El {
    let track = if on { row().justify_end() } else { row() };
    track
        .size(26.0, 16.0)
        .radius(8.0)
        .padding(2.0)
        .fill(if on { p.accent } else { p.layer3 })
        .box_shadow(Pal::ring_in(p.border_muted))
        .child(el().size(12.0, 12.0).radius(6.0).fill(p.switch_thumb))
        .a11y_hidden()
}

pub fn avatar(p: &Pal, label: &str, accent: Accent, size: f32) -> El {
    let ink = accent_color(p, accent);
    el()
        .size(size, size)
        .radius(size * 0.28)
        .center()
        .fill(ink.alpha(0.16))
        .box_shadow(Pal::ring_in(ink.alpha(0.35)))
        .child(text(label.to_owned()).font(TextStyle::new(13.0, 600.0).lh(16.0)).color(ink))
}

pub fn code_block(p: &Pal, code: &str) -> El {
    col()
        .w_full()
        .padding(12.0)
        .radius(8.0)
        .fill(p.bg_deep)
        .box_shadow(Pal::ring_in(p.border_muted))
        .child(text(code.to_owned()).font(CODE).color(p.text).w_full().wrap_anywhere().dir(Direction::Ltr))
}
