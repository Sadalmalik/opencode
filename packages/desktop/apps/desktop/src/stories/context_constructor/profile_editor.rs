//! `Context Constructor/Profile editor`: one page with every profile section — rules, blocks,
//! triggers, and plugin order.

use opencode_ui::palette::{Pal, kit};
use opencode_ui::scroller::{self, Bar};
use opencode_ui::widgets::button;
use rune::{Color, Direction, El, col, icon, row, spacer, text};
use rune_kit::ButtonVariant;
use rune_theme_opencode::icons as ic;

use super::data::{
    BUILD_BLOCKS, BUILD_RULES, BUILD_TOOLS, BUILD_TRIGGERS, BlockNode, BranchNode, PLAN_BLOCKS, PLAN_RULES,
    PLAN_TOOLS, PLAN_TRIGGERS, PLUGINS, PluginRow, RuleRow, ToolAccess, ToolRow, TriggerRow,
};
use super::shared::{self, Section};
use crate::App;

pub const VARIANTS: &[(&str, usize)] = &[("Build", 0), ("Plan", 1)];

pub fn view(s: &App, p: &Pal) -> El {
    let plan = *s.fixture_run.variant == 1;
    let header = editor_header(p, plan);
    let content = col()
        .w_full()
        .px(20.0)
        .py(16.0)
        .gap(14.0)
        .child(rules_section(p, plan))
        .child(blocks_section(p, plan))
        .child(triggers_section(p, plan))
        .child(plugins_section(p))
        .child(rune::el().h(4.0));
    let viewport = col().w_full().grow(1.0).shrink().min_h(0.0);
    let body = scroller::scroller("cc-editor-scroll").bar(Bar::ScrollView).build::<App>(p, viewport, content);
    shared::page(p, "cc-profile-editor", Section::Profiles, header, body)
}

fn editor_header(p: &Pal, plan: bool) -> El {
    let name = if plan { "Plan" } else { "Build" };
    let subtitle = if plan {
        "Read-only agent for exploring the codebase and planning work before implementation."
    } else {
        "The default agent. Executes tools based on configured permissions."
    };
    let path = if plan {
        "~/.config/opencode/profiles/plan/profile.jsonc"
    } else {
        "~/.config/opencode/profiles/build/profile.jsonc"
    };
    let mut title_row = row()
        .gap(8.0)
        .center_y()
        .child(text(name).font(shared::TITLE).color(p.text))
        .child(shared::neutral_badge(p, "primary"));
    if !plan {
        title_row = title_row.child(shared::subtle_badge(p, "default"));
    }
    row()
        .key("cc-editor-header")
        .w_full()
        .px(20.0)
        .py(14.0)
        .gap(12.0)
        .items_center()
        .child(button("Back", ButtonVariant::Ghost).icon(&ic::ARROW_LEFT).build(&kit(p)))
        .child(
            col()
                .grow(1.0)
                .shrink()
                .min_w(0.0)
                .gap(2.0)
                .child(title_row)
                .child(
                    row()
                        .gap(6.0)
                        .center_y()
                        .min_w(0.0)
                        .child(text(subtitle).font(shared::SMALL).color(p.muted).truncate())
                        .child(text("·").font(shared::SMALL).color(p.faint))
                        .child(text(path).font(shared::CODE_SMALL).color(p.faint).dir(Direction::Ltr).truncate()),
                ),
        )
        .child(
            row()
                .gap(8.0)
                .child(button("Duplicate", ButtonVariant::Neutral).icon(&ic::COPY).build(&kit(p)))
                .child(button("Save changes", ButtonVariant::Contrast).build(&kit(p))),
        )
}

fn rules_section(p: &Pal, plan: bool) -> El {
    let rules = if plan { PLAN_RULES } else { BUILD_RULES };
    let tools = if plan { PLAN_TOOLS } else { BUILD_TOOLS };
    let aside = row()
        .gap(8.0)
        .center_y()
        .child(shared::neutral_badge(p, &format!("{} rules", rules.len())))
        .child(button("Add rule", ButtonVariant::Neutral).icon(&ic::PLUS).build(&kit(p)));
    let mut body = col().w_full().child(tools_row(p, tools));
    for rule in rules {
        body = body.child(shared::rule(p)).child(rule_row(p, rule));
    }
    shared::section(
        p,
        "cc-rules",
        &ic::SLIDERS,
        "Rules & restrictions",
        "Permissions, available tools, and limits applied to this profile. Later rules win.",
        Some(aside),
        body,
    )
}

fn tools_row(p: &Pal, tools: &[ToolRow]) -> El {
    let mut chips = row().gap(4.0).flex_wrap().grow(1.0).shrink().min_w(0.0);
    for tool in tools {
        chips = chips.child(tool_chip(p, tool));
    }
    row()
        .w_full()
        .px(14.0)
        .py(10.0)
        .gap(10.0)
        .items_start()
        .child(text("Tools").font(shared::SMALL_MED).color(p.muted).w(84.0).pt(2.0))
        .child(chips)
}

fn tool_chip(p: &Pal, tool: &ToolRow) -> El {
    let (fill, ink, border) = match tool.access {
        ToolAccess::Allowed => (p.layer2, p.text, p.border),
        ToolAccess::Restricted => (p.v2.warning.bg, p.v2.warning.fg, p.v2.warning.border),
        ToolAccess::Denied => (p.bg_deep, p.faint, p.border_muted),
    };
    let chip = row()
        .h(20.0)
        .px(6.0)
        .center_y()
        .radius(4.0)
        .fill(fill)
        .box_shadow(Pal::ring_in(border))
        .child(text(tool.name).font(shared::CODE_SMALL).color(ink));
    if tool.access == ToolAccess::Denied { chip.opacity(0.65) } else { chip }
}

fn rule_row(p: &Pal, rule: &RuleRow) -> El {
    row()
        .key(format!("cc-rule-{}-{}", rule.action, rule.resource))
        .w_full()
        .px(14.0)
        .py(9.0)
        .gap(8.0)
        .center_y()
        .child(text(rule.action).font(shared::CODE).color(p.text).w(96.0))
        .child(text("on").font(shared::SMALL).color(p.faint))
        .child(
            text(rule.resource)
                .font(shared::CODE)
                .color(p.muted)
                .grow(1.0)
                .shrink()
                .min_w(0.0)
                .truncate()
                .dir(Direction::Ltr),
        )
        .child(text(rule.note).font(shared::SMALL).color(p.faint).w(220.0).truncate())
        .child(shared::neutral_badge(p, rule.source))
        .child(shared::effect_badge(p, rule.effect))
}

fn blocks_section(p: &Pal, plan: bool) -> El {
    let blocks = if plan { PLAN_BLOCKS } else { BUILD_BLOCKS };
    let inactive = count_inactive(blocks);
    let aside = row()
        .gap(8.0)
        .center_y()
        .child(shared::neutral_badge(p, &format!("{inactive} inactive")))
        .child(button("Add block", ButtonVariant::Neutral).icon(&ic::PLUS).build(&kit(p)));
    let mut body = col().w_full();
    for (idx, block) in blocks.iter().enumerate() {
        if idx > 0 {
            body = body.child(shared::rule(p));
        }
        body = body.child(block_tree(p, block, 0));
    }
    body = body.child(shared::rule(p)).child(add_block_row(p));
    shared::section(
        p,
        "cc-blocks",
        &ic::FILE_TREE,
        "Context blocks",
        "Rendered in order into the system context. Inactive blocks stay listed but contribute nothing.",
        Some(aside),
        body,
    )
}

fn count_inactive(nodes: &[BlockNode]) -> usize {
    let mut count = 0;
    for node in nodes {
        if !node.active {
            count += 1;
        }
        count += node.branches.iter().filter(|branch| !branch.active).count();
        count += count_inactive(node.children);
    }
    count
}

fn block_tree(p: &Pal, node: &BlockNode, depth: u8) -> El {
    let header = block_header(p, node, depth);
    let mut wrap = col().w_full().child(if node.active { header } else { header.opacity(0.58) });
    if let Some(detail) = node.detail.or(node.prompt) {
        let indent = 70.0 + depth as f32 * 18.0;
        let detail_row = row()
            .w_full()
            .pl(indent)
            .pr(14.0)
            .pb(7.0)
            .child(text(detail.to_owned()).font(shared::SMALL).color(p.faint).truncate());
        wrap = wrap.child(if node.active { detail_row } else { detail_row.opacity(0.58) });
    }
    if !node.branches.is_empty() {
        let mut branches = col().w_full().gap(4.0).pl(56.0).pr(14.0).pb(8.0);
        for branch in node.branches {
            branches = branches.child(branch_row(p, branch));
        }
        wrap = wrap.child(branches);
    }
    if !node.children.is_empty() {
        let mut children = col().w_full().gap(2.0).pl(18.0).border_sides([0.0, 0.0, 0.0, 1.0], p.border_muted);
        for child in node.children {
            children = children.child(block_tree(p, child, depth + 1));
        }
        wrap = wrap.child(children);
    }
    wrap
}

fn block_header(p: &Pal, node: &BlockNode, depth: u8) -> El {
    row()
        .key(format!("cc-block-{depth}-{}", node.name))
        .w_full()
        .px(14.0)
        .py(8.0)
        .gap(8.0)
        .items_start()
        .child(icon(&shared::DRAG_HANDLE, 14.0).color(p.icon_faint).mt(3.0))
        .child(col().mt(1.0).child(shared::toggle(p, node.enabled)))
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
                        .child(
                            text(node.name.to_owned())
                                .font(shared::BODY_MED)
                                .color(if node.active { p.text } else { p.muted }),
                        )
                        .child(shared::type_badge(p, node.kind))
                        .children(node.mode.map(|mode| shared::mode_badge(p, mode))),
                )
                .child(
                    row()
                        .gap(6.0)
                        .items_center()
                        .flex_wrap()
                        .children(node.condition.map(|condition| shared::condition_chip(p, condition)))
                        .child(shared::status_dot(p, node.active))
                        .child(
                            text(node.reason.to_owned())
                                .font(shared::SMALL)
                                .color(if node.active { p.muted } else { p.faint })
                                .wrap(),
                        ),
                ),
        )
        .child(shared::status_badge(p, node.active))
}

fn branch_row(p: &Pal, branch: &BranchNode) -> El {
    let label = if branch.label == "IF" {
        shared::accent_badge(p, "IF")
    } else {
        shared::neutral_badge(p, "ELSE")
    };
    let meta = row()
        .gap(6.0)
        .center_y()
        .flex_wrap()
        .child(label)
        .children(branch.condition.map(|condition| shared::condition_chip(p, condition)))
        .child(shared::status_dot(p, branch.active))
        .child(
            text(branch.reason.to_owned())
                .font(shared::SMALL)
                .color(if branch.active { p.muted } else { p.faint })
                .wrap(),
        );
    let prompt = text(branch.prompt.to_owned())
        .font(shared::SMALL)
        .color(if branch.active { p.text } else { p.faint })
        .wrap();
    let line = row()
        .w_full()
        .gap(8.0)
        .items_start()
        .px(10.0)
        .py(8.0)
        .radius(6.0)
        .fill(if branch.active { p.bg_deep } else { Color::TRANSPARENT })
        .child(
            col()
                .grow(1.0)
                .shrink()
                .min_w(0.0)
                .gap(3.0)
                .child(meta)
                .child(prompt),
        );
    if branch.active { line } else { line.opacity(0.58) }
}

fn add_block_row(p: &Pal) -> El {
    row()
        .w_full()
        .px(14.0)
        .py(10.0)
        .gap(8.0)
        .center_y()
        .child(button("Add block", ButtonVariant::Neutral).icon(&ic::PLUS).build(&kit(p)))
        .child(button("Add IF / ELSE", ButtonVariant::GhostMuted).build(&kit(p)))
        .child(spacer())
        .child(
            text("Drag to reorder · placeholders reference child names as ${role}")
                .font(shared::SMALL)
                .color(p.faint),
        )
}

fn triggers_section(p: &Pal, plan: bool) -> El {
    let triggers = if plan { PLAN_TRIGGERS } else { BUILD_TRIGGERS };
    let aside = row()
        .gap(8.0)
        .center_y()
        .child(shared::neutral_badge(p, &format!("{} triggers", triggers.len())))
        .child(button("Add trigger", ButtonVariant::Neutral).icon(&ic::PLUS).build(&kit(p)));
    let mut body = col().w_full();
    for (idx, trigger) in triggers.iter().enumerate() {
        if idx > 0 {
            body = body.child(shared::rule(p));
        }
        body = body.child(trigger_row(p, idx, trigger));
    }
    shared::section(
        p,
        "cc-triggers",
        &ic::REFRESH,
        "Triggers & reactions",
        "Events that evaluate a condition and run a reaction, kept separate from prompt context.",
        Some(aside),
        body,
    )
}

fn trigger_row(p: &Pal, index: usize, trigger: &TriggerRow) -> El {
    let dim = !trigger.active || !trigger.enabled;
    let event_chip = row()
        .h(20.0)
        .px(6.0)
        .center_y()
        .radius(4.0)
        .fill(p.bg_deep)
        .box_shadow(Pal::ring_in(p.border_muted))
        .child(text(trigger.event).font(shared::CODE_SMALL).color(p.text).dir(Direction::Ltr));
    let line = row()
        .key(format!("cc-trigger-{index}-{}", trigger.event))
        .w_full()
        .px(14.0)
        .py(9.0)
        .gap(10.0)
        .items_center()
        .child(shared::status_dot(p, trigger.active))
        .child(
            col()
                .grow(1.0)
                .shrink()
                .min_w(0.0)
                .gap(2.0)
                .child(
                    row()
                        .gap(6.0)
                        .center_y()
                        .child(event_chip)
                        .children(trigger.condition.map(|condition| shared::condition_chip(p, condition)))
                        .child(text("→").font(shared::SMALL).color(p.faint))
                        .child(
                            text(trigger.reaction.to_owned())
                                .font(shared::SMALL_MED)
                                .color(if trigger.active { p.text } else { p.muted })
                                .truncate(),
                        ),
                )
                .child(text(trigger.reason).font(shared::SMALL).color(p.faint)),
        )
        .child(shared::toggle(p, trigger.enabled));
    if dim { line.opacity(0.58) } else { line }
}

fn plugins_section(p: &Pal) -> El {
    let enabled = PLUGINS.iter().filter(|plugin| plugin.enabled).count();
    let aside = row()
        .gap(8.0)
        .center_y()
        .child(shared::neutral_badge(p, &format!("{enabled} enabled")))
        .child(button("Add plugin", ButtonVariant::Neutral).icon(&ic::PLUS).build(&kit(p)));
    let mut body = col().w_full();
    for (idx, plugin) in PLUGINS.iter().enumerate() {
        if idx > 0 {
            body = body.child(shared::rule(p));
        }
        body = body.child(plugin_row(p, idx + 1, plugin));
    }
    shared::section(
        p,
        "cc-plugins",
        &ic::CODE_LINES,
        "Plugin order",
        "Transformations run top to bottom after the profile context blocks are rendered.",
        Some(aside),
        body,
    )
}

fn plugin_row(p: &Pal, index: usize, plugin: &PluginRow) -> El {
    let dim = !plugin.enabled;
    let line = row()
        .key(format!("cc-plugin-{}", plugin.name))
        .w_full()
        .px(14.0)
        .py(9.0)
        .gap(10.0)
        .items_center()
        .child(icon(&shared::DRAG_HANDLE, 14.0).color(p.icon_faint))
        .child(text(format!("{index:02}")).font(shared::CODE_SMALL).color(p.faint).w(22.0))
        .child(
            col()
                .grow(1.0)
                .shrink()
                .min_w(0.0)
                .gap(1.0)
                .child(
                    text(plugin.name)
                        .font(shared::BODY_MED)
                        .color(if plugin.enabled { p.text } else { p.muted }),
                )
                .child(text(plugin.description).font(shared::SMALL).color(p.muted).truncate()),
        )
        .child(shared::toggle(p, plugin.enabled));
    if dim { line.opacity(0.58) } else { line }
}
