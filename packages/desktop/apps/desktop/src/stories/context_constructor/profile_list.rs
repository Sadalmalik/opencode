//! `Context Constructor/Profile list`: profiles, the collapsed Service group, and add/duplicate actions.

use opencode_ui::palette::{Pal, kit};
use opencode_ui::scroller::{self, Bar};
use opencode_ui::widgets::button;
use rune::{Align, Color, Direction, El, col, el, icon, row, spacer, text};
use rune_kit::ButtonVariant;
use rune_theme_opencode::icons as ic;

use super::data::{PROFILES, ProfileRow, SERVICE_PROFILES};
use super::shared::{self, Section};
use crate::App;

pub const VARIANTS: &[(&str, usize)] = &[
    ("Default", 0),
    ("Reviewer selected", 1),
    ("Service expanded", 2),
    ("Empty", 3),
];

pub fn view(s: &App, p: &Pal) -> El {
    let variant = *s.fixture_run.variant;
    let actions = row()
        .gap(8.0)
        .child(button("Duplicate", ButtonVariant::Neutral).icon(&ic::COPY).build(&kit(p)))
        .child(button("New profile", ButtonVariant::Contrast).icon(&ic::PLUS).build(&kit(p)));
    let header = shared::header(
        p,
        "Profiles",
        "Profiles decide what an agent can do and which context blocks it receives before each request.",
        actions,
    );
    let body = if variant == 3 { empty_state(p) } else { list_body(p, variant) };
    shared::page(p, "cc-profile-list", Section::Profiles, header, body)
}

fn list_body(p: &Pal, variant: usize) -> El {
    let selected_id = if variant == 1 { "reviewer" } else { "build" };
    let service_open = variant == 2;
    let mut content = col().w_full().px(20.0).py(12.0).gap(12.0);

    content = content.child(group_label(p, "PROFILES", &format!("{} profiles", PROFILES.len())));
    let mut list = shared::card(p);
    for (idx, profile) in PROFILES.iter().enumerate() {
        if idx > 0 {
            list = list.child(shared::rule(p));
        }
        list = list.child(profile_row(p, profile, profile.id == selected_id, false));
    }
    content = content.child(list);

    let mut service = shared::card(p);
    service = service.child(service_header(p, service_open, SERVICE_PROFILES.len()));
    if service_open {
        for profile in SERVICE_PROFILES {
            service = service.child(shared::rule(p)).child(profile_row(p, profile, false, true));
        }
    }
    content = content.child(service);
    content = content.child(path_hint(p));

    let viewport = col().w_full().grow(1.0).shrink().min_h(0.0);
    scroller::scroller("cc-profile-list-scroll").bar(Bar::ScrollView).build::<App>(p, viewport, content)
}

fn group_label(p: &Pal, label: &str, meta: &str) -> El {
    row()
        .w_full()
        .gap(8.0)
        .center_y()
        .child(text(label.to_owned()).font(shared::LABEL).color(p.faint))
        .child(text(meta.to_owned()).font(shared::SMALL).color(p.faint))
}

fn profile_row(p: &Pal, profile: &ProfileRow, selected: bool, service: bool) -> El {
    let initial = profile.name.chars().next().unwrap_or('?').to_string();
    let mut badges = row().gap(5.0).center_y().flex_wrap();
    badges = badges.child(shared::neutral_badge(p, profile.mode));
    if selected {
        badges = badges.child(shared::accent_badge(p, "selected"));
    }
    if profile.default {
        badges = badges.child(shared::subtle_badge(p, "default"));
    }
    for badge in profile.badges {
        badges = badges.child(shared::subtle_badge(p, badge));
    }
    badges = badges.child(
        text(format!("{} blocks · {} rules", profile.blocks, profile.rules))
            .font(shared::SMALL)
            .color(p.faint),
    );

    let copy = col()
        .grow(1.0)
        .shrink()
        .min_w(0.0)
        .gap(4.0)
        .child(text(profile.name.to_owned()).font(shared::BODY_MED).color(if service { p.muted } else { p.text }))
        .child(text(profile.description.to_owned()).font(shared::SMALL).color(p.muted).wrap())
        .child(badges);

    let mut row = row()
        .key(format!("cc-profile-{}", profile.id))
        .w_full()
        .px(14.0)
        .py(10.0)
        .gap(12.0)
        .items_start()
        .fill(if selected { p.row_active } else { Color::TRANSPARENT })
        .child(shared::avatar(p, &initial, profile.accent, 34.0))
        .child(copy);
    if selected && !service {
        row = row.child(col().mt(3.0).child(icon(&ic::CHEVRON_RIGHT, 14.0).color(p.icon_muted)));
    }
    if service {
        row.opacity(0.78)
    } else {
        row
    }
}

fn service_header(p: &Pal, expanded: bool, count: usize) -> El {
    let chevron = if expanded { &ic::CHEVRON_DOWN } else { &ic::CHEVRON_RIGHT };
    row()
        .key("cc-service-header")
        .w_full()
        .px(14.0)
        .py(11.0)
        .gap(8.0)
        .center_y()
        .child(icon(chevron, 14.0).color(p.icon_muted))
        .child(text("Service").font(shared::BODY_MED).color(p.text))
        .child(shared::neutral_badge(p, &count.to_string()))
        .child(
            text("Hidden profiles for compaction, titles, and summaries")
                .font(shared::SMALL)
                .color(p.faint)
                .grow(1.0)
                .shrink()
                .min_w(0.0)
                .truncate(),
        )
        .child(shared::neutral_badge(p, "hidden"))
}

fn path_hint(p: &Pal) -> El {
    row()
        .w_full()
        .px(14.0)
        .py(10.0)
        .gap(8.0)
        .center_y()
        .radius(8.0)
        .fill(p.layer1)
        .box_shadow(Pal::ring_in(p.border_muted))
        .child(icon(&ic::FOLDER, 14.0).color(p.icon_muted))
        .child(text("Profiles live in").font(shared::SMALL).color(p.faint))
        .child(
            text("~/.config/opencode/profiles/<id>/profile.jsonc")
                .font(shared::CODE_SMALL)
                .color(p.muted)
                .dir(Direction::Ltr),
        )
        .child(spacer())
        .child(text("JSONC · hot reloaded").font(shared::SMALL).color(p.faint))
}

fn empty_state(p: &Pal) -> El {
    let glyph = el()
        .size(46.0, 46.0)
        .radius(12.0)
        .center()
        .fill(p.layer1)
        .box_shadow(Pal::ring_in(p.border_muted))
        .child(icon(&ic::FILE_TREE, 20.0).color(p.icon_muted));
    col().w_full().grow(1.0).shrink().min_h(0.0).center().child(
        col()
            .max_w(380.0)
            .items_center()
            .gap(10.0)
            .child(glyph)
            .child(text("No profiles yet").font(shared::HEADING).color(p.text))
            .child(
                text("Create a profile to define what an agent can do and which context blocks it receives.")
                    .font(shared::BODY)
                    .color(p.muted)
                    .wrap()
                    .align(Align::Center),
            )
            .child(button("New profile", ButtonVariant::Contrast).icon(&ic::PLUS).build(&kit(p))),
    )
}
