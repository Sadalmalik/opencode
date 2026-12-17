//! `Context Constructor/Chat context`: the read-only `Context · Build` summary before the first
//! message, collapsed or expanded with active blocks and the Show inactive switch.

use opencode_ui::palette::{Pal, kit};
use opencode_ui::scroller::{self, Bar};
use opencode_ui::widgets::button;
use rune::{El, col, el, icon, row, spacer, text};
use rune_kit::ButtonVariant;
use rune_theme_opencode::icons as ic;

use super::data::{Accent, CHAT_BLOCKS, ChatBlock};
use super::shared::{self, Section};
use crate::App;

pub const VARIANTS: &[(&str, usize)] = &[
    ("Collapsed", 0),
    ("Expanded · active only", 1),
    ("Expanded · show inactive", 2),
];

pub fn view(s: &App, p: &Pal) -> El {
    let variant = *s.fixture_run.variant;
    let actions = row()
        .gap(8.0)
        .center_y()
        .child(button("Switch profile", ButtonVariant::Neutral).build(&kit(p)));
    let header = shared::header(
        p,
        "Chat context",
        "How the selected profile's context appears before the first message in a conversation.",
        actions,
    );
    let content = col().w_full().items_center().padding(20.0).child(chat_card(p, variant));
    let viewport = col().w_full().grow(1.0).shrink().min_h(0.0);
    let body = scroller::scroller("cc-chat-scroll").bar(Bar::ScrollView).build::<App>(p, viewport, content);
    shared::page(p, "cc-chat-context", Section::Chat, header, body)
}

fn chat_card(p: &Pal, variant: usize) -> El {
    let expanded = variant != 0;
    let show_inactive = variant == 2;
    let active_count = CHAT_BLOCKS.iter().filter(|block| block.active).count();
    let inactive_count = CHAT_BLOCKS.len() - active_count;

    let mut context = col()
        .w_full()
        .radius(8.0)
        .fill(p.layer1)
        .box_shadow(Pal::ring_in(p.border_muted))
        .clip_rounded(8.0)
        .child(context_header(p, expanded, show_inactive, active_count, inactive_count));
    if expanded {
        let mut list = col().w_full().py(4.0);
        for block in CHAT_BLOCKS.iter().filter(|block| show_inactive || block.active) {
            list = list.child(chat_block_row(p, block));
        }
        context = context.child(shared::rule(p)).child(list);
    }

    col()
        .key("cc-chat-card")
        .w(780.0)
        .gap(14.0)
        .padding(18.0)
        .radius(10.0)
        .fill(p.bg_deep)
        .box_shadow(Pal::ring_in(p.border_muted))
        .child(context)
        .child(user_message(p))
        .child(assistant_message(p))
}

fn context_header(p: &Pal, expanded: bool, show_inactive: bool, active: usize, inactive: usize) -> El {
    let chevron = if expanded { &ic::CHEVRON_DOWN } else { &ic::CHEVRON_RIGHT };
    let meta = if expanded {
        if show_inactive {
            format!("{active} active · {inactive} inactive")
        } else {
            format!("{active} active blocks · 1,840 chars")
        }
    } else {
        format!("{active} active blocks · {inactive} inactive")
    };
    let mut right = row().gap(8.0).center_y();
    if expanded {
        right = right.child(
            row()
                .gap(6.0)
                .center_y()
                .child(text("Show inactive").font(shared::SMALL).color(p.muted))
                .child(shared::toggle(p, show_inactive)),
        );
    }
    right = right.child(text(meta).font(shared::SMALL).color(p.faint));
    row()
        .key("cc-context-summary")
        .w_full()
        .px(10.0)
        .py(9.0)
        .gap(8.0)
        .center_y()
        .child(icon(chevron, 14.0).color(p.icon_muted))
        .child(text("Context").font(shared::BODY_MED).color(p.text))
        .child(text("·").font(shared::BODY_MED).color(p.faint))
        .child(text("Build").font(shared::BODY_MED).color(p.text))
        .child(spacer())
        .child(right)
}

fn chat_block_row(p: &Pal, block: &ChatBlock) -> El {
    let dot = el()
        .size(6.0, 6.0)
        .radius(3.0)
        .shrink()
        .fill(if block.active { p.success } else { p.faint });
    let line = row()
        .key(format!("cc-chat-block-{}", block.name))
        .w_full()
        .px(10.0)
        .py(6.0)
        .gap(6.0)
        .center_y()
        .children((block.depth > 0).then(|| el().w(block.depth as f32 * 16.0)))
        .child(dot)
        .child(
            text(block.name)
                .font(shared::SMALL_MED)
                .color(if block.active { p.text } else { p.muted })
                .shrink(),
        )
        .child(shared::type_badge(p, block.kind))
        .children(block.mode.map(|mode| shared::mode_badge(p, mode)))
        .children(block.condition.map(|condition| shared::condition_chip(p, condition)))
        .child(spacer())
        .child(
            text(block.reason)
                .font(shared::SMALL)
                .color(if block.active { p.muted } else { p.faint })
                .shrink()
                .min_w(0.0)
                .truncate(),
        );
    if block.active { line } else { line.opacity(0.55) }
}

fn user_message(p: &Pal) -> El {
    row().w_full().justify_end().child(
        col()
            .max_w(500.0)
            .px(12.0)
            .py(8.0)
            .radius(10.0)
            .fill(p.layer3)
            .child(
                text("How is the Build profile's context assembled for this session?")
                    .font(shared::BODY)
                    .color(p.text)
                    .wrap(),
            ),
    )
}

fn assistant_message(p: &Pal) -> El {
    row()
        .w_full()
        .gap(10.0)
        .items_start()
        .child(shared::avatar(p, "B", Accent::Blue, 26.0))
        .child(
            col()
                .grow(1.0)
                .shrink()
                .min_w(0.0)
                .gap(4.0)
                .child(
                    row()
                        .gap(6.0)
                        .center_y()
                        .child(text("Build").font(shared::SMALL_MED).color(p.text))
                        .child(text("primary").font(shared::SMALL).color(p.faint)),
                )
                .child(
                    text("I load the active context blocks in profile order before your first message: the build prompt, its tool guidance, execution style, and repo rules. Inactive blocks stay in the profile, skipped for this session.")
                        .font(shared::BODY)
                        .color(p.text)
                        .wrap(),
                ),
        )
}
