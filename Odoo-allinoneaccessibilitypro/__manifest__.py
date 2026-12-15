# -*- coding: utf-8 -*-
{
    'name': 'All in One Accessibility Pro',
    'category': 'Website',
    'version': '1.2',
    'license': 'OPL-1',
    'summary': 'Website accessibility widget for improving WCAG 2.0, 2.1, 2.2 and ADA, EAA compliance',
    'price': 999.00,
    'currency': 'USD',
    'description': '',
    'author': 'Skynet Technologies USA LLC',
    'website': 'https://www.skynettechnologies.com/all-in-one-accessibility',
    # Paid module. Data module: no Python code. The settings page is a client
    # action whose JavaScript talks to the Skynet Technologies API from the
    # admin's browser (registers the website on the paid plan, keeps the widget
    # token), and the widget script is added to the website by a QWeb template.
    'depends': ['web', 'website'],
    'data': [
        'views/aioa_settings_action.xml',
        'views/res_config_settings_views.xml',
        'views/website_templates.xml',
    ],
    'assets': {
        'web.assets_backend': [
            'odoo_allinoneaccessibilitypro/static/src/settings/aioa_settings.css',
            'odoo_allinoneaccessibilitypro/static/src/settings/aioa_config.js',
            'odoo_allinoneaccessibilitypro/static/src/settings/aioa_router.js',
            'odoo_allinoneaccessibilitypro/static/src/settings/aioa_page.js',
            'odoo_allinoneaccessibilitypro/static/src/settings/aioa_settings_action.js',
            'odoo_allinoneaccessibilitypro/static/src/settings/aioa_settings_action.xml',
        ],
    },
    'images': ['static/description/banner.jpg'],
    'installable': True,
    'application': True,
    'auto_install': False,
    'support': 'hello@skynettechnologies.com',
}
